// Termómetro del monotributo: en qué categoría está la tienda, cuánto vendió en los últimos 12 meses
// contra el tope, a qué ritmo viene, cuándo lo pasaría y qué pasa en las próximas recategorizaciones.
// Todo es una estimación con las ventas que guarda Rentia: no reemplaza al contador ni a ARCA.
// Este archivo no importa nada: lo usan el panel (navegador), el servidor y las pruebas.

export const MONOTRIBUTO_CATEGORIES=['A','B','C','D','E','F','G','H','I','J','K'] as const;
export type MonotributoCategory=typeof MONOTRIBUTO_CATEGORIES[number];
export type MonotributoActivity='bienes'|'servicios';
export type CategoryRow={key:MonotributoCategory;cap:number;fee:Record<MonotributoActivity,number>};

// ─── Tabla de categorías: ACTUALIZAR CADA FEBRERO Y CADA AGOSTO ───
// Tope de ingresos brutos anuales y cuota mensual total (impuesto integrado + jubilación + obra social).
// Valores vigentes desde el 1 de agosto de 2026 (ARCA los actualiza por inflación en febrero y agosto).
// Fuente: tabla de ARCA publicada en agosto de 2026 (https://www.afip.gob.ar/monotributo/categorias.asp),
// copiada de Ámbito, 02/08/2026. Al cambiar los valores, cambiar también validFrom.
export const MONOTRIBUTO_TABLE:{validFrom:string;source:string;categories:CategoryRow[]}={
  validFrom:'2026-08-01',
  source:'ARCA, escalas vigentes desde agosto de 2026',
  categories:[
    {key:'A',cap:12_009_410.45,fee:{bienes:49_527.18,servicios:49_527.18}},
    {key:'B',cap:17_595_182.74,fee:{bienes:56_379.08,servicios:56_379.08}},
    {key:'C',cap:24_670_494.31,fee:{bienes:64_530.58,servicios:66_020.12}},
    {key:'D',cap:30_628_651.43,fee:{bienes:82_564.81,servicios:84_612.93}},
    {key:'E',cap:36_028_231.33,fee:{bienes:108_267.51,servicios:119_811.45}},
    {key:'F',cap:45_151_659.41,fee:{bienes:129_930.65,servicios:150_784.21}},
    {key:'G',cap:53_995_798.87,fee:{bienes:158_815.05,servicios:230_312.94}},
    {key:'H',cap:81_924_660.37,fee:{bienes:317_895.01,servicios:522_706.68}},
    {key:'I',cap:91_699_761.90,fee:{bienes:474_992.78,servicios:963_747.86}},
    {key:'J',cap:105_012_519.20,fee:{bienes:580_793.69,servicios:1_167_299.76}},
    {key:'K',cap:126_610_838.75,fee:{bienes:702_103.24,servicios:1_614_446.04}},
  ],
};

// Avisos: cerca del tope = desde el 85 % (dashboard) y meses «casi» = desde el 90 % (grilla de meses).
export const ALERT_SHARE=0.85;
export const NEAR_SHARE=0.9;

export const isCategory=(value:unknown):value is MonotributoCategory=>typeof value==='string'&&(MONOTRIBUTO_CATEGORIES as readonly string[]).includes(value);
export const categoryRow=(key:MonotributoCategory,table=MONOTRIBUTO_TABLE)=>table.categories.find(row=>row.key===key)!;
// Categoría que corresponde a lo vendido en 12 meses: la primera cuyo tope lo cubre. null = pasó el tope de la K.
export function categoryFor(amount:number,table=MONOTRIBUTO_TABLE):MonotributoCategory|null {
  return table.categories.find(row=>amount<=row.cap)?.key??null;
}

// ARCA guarda la categoría como texto («F VENTA DE COSAS MUEBLES», «Categoría H - Locaciones…»).
export function parseArcaCategory(text:string|null|undefined):{category:MonotributoCategory|null;activity:MonotributoActivity|null} {
  const clean=String(text||'').trim().toUpperCase();
  const match=clean.match(/^(?:CATEGOR[IÍ]A\s*)?([A-K])(?![A-Z])/);
  const activity=/SERVICIO|LOCACI/.test(clean)?'servicios':/VENTA|COSAS? MUEBLE|BIENES/.test(clean)?'bienes':null;
  return {category:match&&isCategory(match[1])?match[1]:null,activity};
}

// ─── Meses ───
export const addMonths=(month:string,count:number)=>{
  const total=Number(month.slice(0,4))*12+Number(month.slice(5,7))-1+count;
  return `${Math.floor(total/12)}-${String(total%12+1).padStart(2,'0')}`;
};
export const daysInMonth=(month:string)=>new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
const MONTH_SHORT=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const MONTH_LONG=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
export const monthShort=(month:string)=>`${MONTH_SHORT[Number(month.slice(5,7))-1]} ${month.slice(2,4)}`;
export const monthLong=(month:string)=>MONTH_LONG[Number(month.slice(5,7))-1];

// ─── Recategorizaciones ───
// Dos por año: hasta el 5 de febrero (se miran las ventas de enero a diciembre del año anterior) y
// hasta el 5 de agosto (de julio del año anterior a junio). La cuota nueva se paga desde ese mes.
export type Recategorization={month:string;deadline:string;firstCounted:string;lastCounted:string};
export function recategorizations(today:string,count=2):Recategorization[] {
  const year=Number(today.slice(0,4)),list:Recategorization[]=[];
  for(let y=year-1;list.length<count&&y<=year+2;y++) for(const m of ['02','08']) {
    const month=`${y}-${m}`,deadline=`${month}-05`;
    if(deadline<today||list.length>=count)continue;
    const lastCounted=m==='02'?`${y-1}-12`:`${y}-06`;
    list.push({month,deadline,firstCounted:addMonths(lastCounted,-11),lastCounted});
  }
  return list;
}

// Primer mes que hay que leer: el más viejo entre los 12 meses móviles y los meses que mira cada
// recategorización abierta. Del 1 al 5 de febrero (o de agosto) la que cierra mira desde hace 13 meses.
export function monotributoDataStart(today:string) {
  return recategorizations(today).reduce((first,item)=>item.firstCounted<first?item.firstCounted:first,addMonths(today.slice(0,7),-11));
}

// ─── Ritmo y proyección ───
export type MonthlySales=Record<string,number>; // 'AAAA-MM' → ventas del mes (en pesos)

// Ritmo por defecto: promedio de los últimos 3 meses cerrados con datos. Sin ningún mes cerrado
// con datos, lo del mes en curso llevado a 30 días.
export function defaultPace(months:MonthlySales,today:string,firstMonth:string|null=null) {
  const current=today.slice(0,7),closed:number[]=[];
  for(let back=1;back<=3;back++) {
    const month=addMonths(current,-back);
    if(firstMonth&&month<firstMonth)break;
    closed.push(Number(months[month]||0));
  }
  if(closed.length)return closed.reduce((sum,value)=>sum+value,0)/closed.length;
  const day=Number(today.slice(8,10));
  return day?Number(months[current]||0)/day*daysInMonth(current):0;
}

export type PathPoint={month:string;value:number;category:MonotributoCategory|null;over:boolean;near:boolean};
export type RecatView=Recategorization&{closed:boolean;value:number;category:MonotributoCategory|null;fee:number|null;feeDiff:number|null;change:'same'|'up'|'down'|'out'};
export type MonotributoModel={
  today:string;month:string;category:MonotributoCategory;activity:MonotributoActivity;cap:number;fee:number;
  actual12:number;usedShare:number;left:number;windowStart:string;dataStart:string;
  pace:number;defaultPace:number;currentMonthProjection:number;
  path:PathPoint[];recats:RecatView[];cross:PathPoint|null;exit:PathPoint|null;alert:boolean;alertReason:'near'|'cross'|null;
};

// Regla de cada número:
// · Vendido en 12 meses = los 11 meses anteriores completos + lo que va del mes en curso.
// · Mes en curso proyectado = lo que va del mes + ritmo × días que faltan / días del mes.
// · Cada mes que viene suma el ritmo y deja afuera el mismo mes del año anterior (12 meses móviles).
// · Recategorización: suma de sus 12 meses (cerrados si ya pasaron, proyectados si no) contra los topes de hoy.
export function monotributoModel(input:{today:string;months:MonthlySales;category:MonotributoCategory;activity?:MonotributoActivity;pace?:number|null;firstMonth?:string|null},table=MONOTRIBUTO_TABLE):MonotributoModel {
  const {today,months,category}=input,activity=input.activity||'bienes';
  const current=today.slice(0,7),day=Number(today.slice(8,10)),dim=daysInMonth(current);
  const row=categoryRow(category,table),cap=row.cap,fee=row.fee[activity];
  const basePace=defaultPace(months,today,input.firstMonth??null);
  const pace=Math.max(0,Number.isFinite(Number(input.pace))&&input.pace!==null&&input.pace!==undefined?Number(input.pace):basePace);
  const actual=(month:string)=>Number(months[month]||0);
  const projection=actual(current)+pace*Math.max(0,dim-day)/dim;
  // Valor de un mes: real si ya pasó, proyectado si es el actual o uno que viene.
  const value=(month:string)=>month<current?actual(month):month===current?projection:pace;
  const rolling=(last:string)=>{let sum=0;for(let back=0;back<12;back++)sum+=value(addMonths(last,-back));return sum;};
  let actual12=0;for(let back=0;back<12;back++)actual12+=actual(addMonths(current,-back));
  const recatList=recategorizations(today);
  const end=recatList.reduce((last,item)=>item.lastCounted>last?item.lastCounted:last,current);
  const path:PathPoint[]=[];
  for(let month=current;month<=end;month=addMonths(month,1)) {
    const total=rolling(month);
    path.push({month,value:total,category:categoryFor(total,table),over:total>cap,near:total<=cap&&total>cap*NEAR_SHARE});
  }
  const order=table.categories.map(item=>item.key);
  const recats:RecatView[]=recatList.map(item=>{
    const total=rolling(item.lastCounted),next=categoryFor(total,table),nextFee=next?categoryRow(next,table).fee[activity]:null;
    const change=next===null?'out':next===category?'same':order.indexOf(next)>order.indexOf(category)?'up':'down';
    return {...item,closed:item.lastCounted<current,value:total,category:next,fee:nextFee,feeDiff:nextFee===null?null:nextFee-fee,change};
  });
  const cross=path.find(point=>point.over)||null;
  const exit=path.find(point=>point.category===null)||null;
  // Aviso del dashboard: a menos del 15 % del tope, o pasa el tope antes de que cierre la próxima recategorización.
  const nextRecat=recats[0];
  const crossesBefore=Boolean(nextRecat&&(nextRecat.closed?nextRecat.value>cap:path.some(point=>point.month<=nextRecat.lastCounted&&point.over)));
  const near=actual12>=cap*ALERT_SHARE;
  return {today,month:current,category,activity,cap,fee,actual12,usedShare:cap?actual12/cap:0,left:cap-actual12,windowStart:addMonths(current,-11),dataStart:monotributoDataStart(today),
    pace,defaultPace:basePace,currentMonthProjection:projection,path,recats,cross,exit,alert:near||crossesBefore,alertReason:crossesBefore?'cross':near?'near':null};
}

// Qué dice el aviso del Dashboard (null = sin aviso). Si la recategorización que viene ya cerró sus
// meses y pasa el tope, eso manda: dice a qué categoría pasa aunque hoy los 12 meses móviles den menos.
export function monotributoAlertKind(model:MonotributoModel):'over'|'recat'|'cross'|'near'|null {
  if(!model.alert)return null;
  const recat=model.recats[0];
  if(model.actual12>model.cap)return 'over';
  if(recat?.closed&&recat.value>model.cap)return 'recat';
  if(model.alertReason==='cross'&&model.cross)return 'cross';
  return 'near';
}

// Paso y máximo del control de ritmo: hasta el doble del ritmo normal (o un sexto del tope), en pasos redondos.
export function paceRange(defaultValue:number,cap:number) {
  const top=Math.max(defaultValue*2,cap/6,100_000);
  const raw=top/100,power=10**Math.floor(Math.log10(raw)),step=[1,2,5,10].map(f=>f*power).find(value=>value>=raw)!;
  return {min:0,max:Math.ceil(top/step)*step,step};
}

// ─── Ajustes guardados ───
// enabled null = la tienda todavía no dijo nada (se usa lo que sabemos de ARCA, la carga de impuestos o el registro).
export type MonotributoSettings={enabled:boolean|null;category:MonotributoCategory|null;activity:MonotributoActivity;source:'saved'|'arca'|'impuestos'|'registro'|null};
export function resolveMonotributoSettings(saved:{enabled:boolean;category:string|null;activity:string|null}|null,hints:{arcaCondition?:string|null;arcaCategory?:string|null;taxRegime?:string|null;profileCondition?:string|null}):MonotributoSettings {
  const arca=parseArcaCategory(hints.arcaCategory);
  if(saved)return {enabled:Boolean(saved.enabled),category:isCategory(saved.category)?saved.category:null,activity:saved.activity==='servicios'?'servicios':'bienes',source:'saved'};
  const activity=arca.activity||'bienes';
  if(hints.arcaCondition)return {enabled:hints.arcaCondition==='monotributo'?true:false,category:hints.arcaCondition==='monotributo'?arca.category:null,activity,source:'arca'};
  if(hints.taxRegime==='mono'||hints.taxRegime==='ri')return {enabled:hints.taxRegime==='mono',category:null,activity,source:'impuestos'};
  if(hints.profileCondition==='monotributo')return {enabled:true,category:null,activity,source:'registro'};
  if(hints.profileCondition==='responsable_inscripto'||hints.profileCondition==='exento')return {enabled:false,category:null,activity,source:'registro'};
  return {enabled:null,category:null,activity,source:null};
}
