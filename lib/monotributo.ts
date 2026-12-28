// Termómetro del monotributo: en qué categoría está la tienda, cuánto vendió en los últimos 12 meses
// contra el tope, a qué ritmo viene, cuándo lo pasaría y qué pasa en las próximas recategorizaciones.
// Todo es una estimación con las ventas que guarda Rentia: no reemplaza al contador ni a ARCA.
// Este archivo no importa nada: lo usan el panel (navegador), el servidor y las pruebas.

export const MONOTRIBUTO_CATEGORIES=['A','B','C','D','E','F','G','H','I','J','K'] as const;
export type MonotributoCategory=typeof MONOTRIBUTO_CATEGORIES[number];
export type MonotributoActivity='bienes'|'servicios';
export type CategoryRow={key:MonotributoCategory;cap:number;fee:Record<MonotributoActivity,number>;area:number;power:number;rent:number};

// ─── Tabla de categorías: ACTUALIZAR CADA FEBRERO Y CADA AGOSTO ───
// Tope de ingresos brutos anuales, cuota mensual total (impuesto integrado + jubilación + obra social) y los
// otros topes que mira ARCA: metros del local, luz por año (kWh) y alquiler por año. maxUnitPrice: precio máximo
// por unidad para quien vende productos (Ley 24.977, anexo, art. 2 inc. c y art. 20 inc. c).
// Valores vigentes desde el 1 de agosto de 2026 (ARCA los actualiza por inflación en febrero y agosto).
// Fuente: tabla de ARCA publicada en agosto de 2026 (https://www.afip.gob.ar/monotributo/categorias.asp),
// revisada contra la página de ARCA el 28/12/2026. Al cambiar los valores, cambiar también validFrom.
export const MONOTRIBUTO_TABLE:{validFrom:string;source:string;maxUnitPrice:number;categories:CategoryRow[]}={
  validFrom:'2026-08-01',
  source:'ARCA, escalas vigentes desde agosto de 2026',
  maxUnitPrice:716_840.77,
  categories:[
    {key:'A',cap:12_009_410.45,fee:{bienes:49_527.18,servicios:49_527.18},area:30,power:3330,rent:2792886.15},
    {key:'B',cap:17_595_182.74,fee:{bienes:56_379.08,servicios:56_379.08},area:45,power:5000,rent:2792886.15},
    {key:'C',cap:24_670_494.31,fee:{bienes:64_530.58,servicios:66_020.12},area:60,power:6700,rent:3816944.41},
    {key:'D',cap:30_628_651.43,fee:{bienes:82_564.81,servicios:84_612.93},area:85,power:10000,rent:3816944.41},
    {key:'E',cap:36_028_231.33,fee:{bienes:108_267.51,servicios:119_811.45},area:110,power:13000,rent:4841002.66},
    {key:'F',cap:45_151_659.41,fee:{bienes:129_930.65,servicios:150_784.21},area:150,power:16500,rent:4841002.66},
    {key:'G',cap:53_995_798.87,fee:{bienes:158_815.05,servicios:230_312.94},area:200,power:20000,rent:5771964.69},
    {key:'H',cap:81_924_660.37,fee:{bienes:317_895.01,servicios:522_706.68},area:200,power:20000,rent:8378658.45},
    {key:'I',cap:91_699_761.90,fee:{bienes:474_992.78,servicios:963_747.86},area:200,power:20000,rent:8378658.45},
    {key:'J',cap:105_012_519.20,fee:{bienes:580_793.69,servicios:1_167_299.76},area:200,power:20000,rent:8378658.45},
    {key:'K',cap:126_610_838.75,fee:{bienes:702_103.24,servicios:1_614_446.04},area:200,power:20000,rent:8378658.45},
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
// Para comparar los últimos meses con los del año anterior hacen falta 14 meses hacia atrás.
export const monotributoReadStart=(today:string)=>[monotributoDataStart(today),addMonths(today.slice(0,7),-14)].sort()[0];
export function monotributoDataStart(today:string) {
  return recategorizations(today).reduce((first,item)=>item.firstCounted<first?item.firstCounted:first,addMonths(today.slice(0,7),-11));
}

// ─── Ritmo y proyección ───
export type MonthlySales=Record<string,number>; // 'AAAA-MM' → ventas del mes (en pesos)

// Ritmo por defecto: promedio de los últimos 3 meses. El mes en curso cuenta desde el día 10, llevado a mes
// completo: si no, una tienda que recién repunta (o que frena) se proyectaba con meses que ya no la representan.
export const CURRENT_MONTH_FROM_DAY=10;
const wholeMonth=(months:MonthlySales,today:string)=>{const day=Number(today.slice(8,10)),current=today.slice(0,7);return day?Number(months[current]||0)/day*daysInMonth(current):0;};
export function defaultPace(months:MonthlySales,today:string,firstMonth:string|null=null) {
  const current=today.slice(0,7),closed:number[]=[];
  if(Number(today.slice(8,10))>=CURRENT_MONTH_FROM_DAY)closed.push(wholeMonth(months,today));
  for(let back=1;closed.length<3;back++) {
    const month=addMonths(current,-back);
    if(firstMonth&&month<firstMonth)break;
    closed.push(Number(months[month]||0));
  }
  if(closed.length)return closed.reduce((sum,value)=>sum+value,0)/closed.length;
  return wholeMonth(months,today);
}

// Temporada: cada mes que viene = el mismo mes del año anterior × cuánto creció la tienda en los últimos meses
// comparables. Solo con historia suficiente: 2 meses comparables o más, ventas en todos los meses del año pasado
// que hacen falta y un cambio razonable (entre la quinta parte y 5 veces). Si no, null y se usa el ritmo parejo.
export type Season={growth:number;byMonth:MonthlySales};
export function seasonPlan(months:MonthlySales,today:string,firstMonth:string|null,until:string):Season|null {
  const current=today.slice(0,7),whole=(month:string)=>firstMonth!==null&&month>firstMonth; // el primer mes puede estar incompleto
  let now=0,before=0,count=0;
  for(let back=Number(today.slice(8,10))>=CURRENT_MONTH_FROM_DAY?0:1;count<3&&back<=3;back++) {
    const month=addMonths(current,-back),last=addMonths(month,-12);
    if(!whole(last))break;
    now+=back?Number(months[month]||0):wholeMonth(months,today);before+=Number(months[last]||0);count++;
  }
  if(count<2||!(before>0))return null;
  const growth=now/before;
  if(!(growth>=0.2&&growth<=5))return null;
  const byMonth:MonthlySales={};
  for(let month=current;month<=until;month=addMonths(month,1)) {
    const last=addMonths(month,-12),sold=Number(months[last]||0);
    if(!whole(last)||!(sold>0))return null;
    byMonth[month]=sold*growth;
  }
  return {growth,byMonth};
}

export type PathPoint={month:string;value:number;category:MonotributoCategory|null;over:boolean;near:boolean};
// sold = lo ya vendido de los meses que se miran; room = lo que falta para el tope; partial = faltan meses de datos.
export type RecatView=Recategorization&{closed:boolean;sold:number;room:number;partial:boolean;value:number;category:MonotributoCategory|null;fee:number|null;feeDiff:number|null;change:'same'|'up'|'down'|'out'};
export type MonotributoModel={
  today:string;month:string;category:MonotributoCategory;activity:MonotributoActivity;cap:number;fee:number;
  actual12:number;usedShare:number;left:number;windowStart:string;dataStart:string;
  pace:number;defaultPace:number;season:Season|null;seasonal:boolean;currentMonthProjection:number;
  path:PathPoint[];recats:RecatView[];cross:PathPoint|null;exit:PathPoint|null;alert:boolean;alertReason:'near'|'cross'|null;
};

// Regla de cada número:
// · Vendido en 12 meses = los 11 meses anteriores completos + lo que va del mes en curso.
// · Mes en curso proyectado = lo que va del mes + ritmo × días que faltan / días del mes.
// · Con historia del año anterior, el ritmo de cada mes sale de la temporada (seasonPlan), salvo que la persona elija otro.
// · Cada mes que viene suma el ritmo y deja afuera el mismo mes del año anterior (12 meses móviles).
// · Recategorización: suma de sus 12 meses (cerrados si ya pasaron, proyectados si no) contra los topes de hoy.
export function monotributoModel(input:{today:string;months:MonthlySales;category:MonotributoCategory;activity?:MonotributoActivity;pace?:number|null;flat?:boolean;firstMonth?:string|null},table=MONOTRIBUTO_TABLE):MonotributoModel {
  const {today,months,category}=input,activity=input.activity||'bienes';
  const current=today.slice(0,7),day=Number(today.slice(8,10)),dim=daysInMonth(current);
  const row=categoryRow(category,table),cap=row.cap,fee=row.fee[activity];
  const basePace=defaultPace(months,today,input.firstMonth??null);
  const recatList=recategorizations(today);
  const end=recatList.reduce((last,item)=>item.lastCounted>last?item.lastCounted:last,current);
  const chosen=input.pace!==null&&input.pace!==undefined&&Number.isFinite(Number(input.pace));
  const season=seasonPlan(months,today,input.firstMonth??null,end),seasonal=season!==null&&!chosen&&!input.flat;
  const pace=Math.max(0,chosen?Number(input.pace):basePace);
  const expected=(month:string)=>seasonal?season!.byMonth[month]??pace:pace;
  const actual=(month:string)=>Number(months[month]||0);
  const projection=actual(current)+expected(current)*Math.max(0,dim-day)/dim;
  // Valor de un mes: real si ya pasó, proyectado si es el actual o uno que viene.
  const value=(month:string)=>month<current?actual(month):month===current?projection:expected(month);
  const rolling=(last:string)=>{let sum=0;for(let back=0;back<12;back++)sum+=value(addMonths(last,-back));return sum;};
  let actual12=0;for(let back=0;back<12;back++)actual12+=actual(addMonths(current,-back));
  const path:PathPoint[]=[];
  for(let month=current;month<=end;month=addMonths(month,1)) {
    const total=rolling(month);
    path.push({month,value:total,category:categoryFor(total,table),over:total>cap,near:total<=cap&&total>cap*NEAR_SHARE});
  }
  const order=table.categories.map(item=>item.key);
  const recats:RecatView[]=recatList.map(item=>{
    const total=rolling(item.lastCounted),next=categoryFor(total,table),nextFee=next?categoryRow(next,table).fee[activity]:null;
    const change=next===null?'out':next===category?'same':order.indexOf(next)>order.indexOf(category)?'up':'down';
    let sold=0;for(let month=item.firstCounted;month<=item.lastCounted&&month<=current;month=addMonths(month,1))sold+=actual(month);
    return {...item,sold,room:cap-sold,partial:Boolean(input.firstMonth&&input.firstMonth>item.firstCounted),closed:item.lastCounted<current,value:total,category:next,fee:nextFee,feeDiff:nextFee===null?null:nextFee-fee,change};
  });
  const cross=path.find(point=>point.over)||null;
  const exit=path.find(point=>point.category===null)||null;
  // Aviso del dashboard: a menos del 15 % del tope, o pasa el tope antes de que cierre la próxima recategorización.
  const nextRecat=recats[0];
  const crossesBefore=Boolean(nextRecat&&(nextRecat.closed?nextRecat.value>cap:path.some(point=>point.month<=nextRecat.lastCounted&&point.over)));
  const near=actual12>=cap*ALERT_SHARE;
  return {today,month:current,category,activity,cap,fee,actual12,usedShare:cap?actual12/cap:0,left:cap-actual12,windowStart:addMonths(current,-11),dataStart:monotributoDataStart(today),
    pace,defaultPace:basePace,season,seasonal,currentMonthProjection:projection,path,recats,cross,exit,alert:near||crossesBefore,alertReason:crossesBefore?'cross':near?'near':null};
}

// Qué dice el aviso del Dashboard (null = sin aviso). Si la recategorización que viene ya cerró sus
// meses y pasa el tope, eso manda: dice a qué categoría pasa aunque hoy los 12 meses móviles den menos.
// «lower»: ya cerraron los meses y puede bajar de categoría (solo si están todos los datos).
export type MonotributoAlertKind='over'|'recat'|'cross'|'near'|'lower';
export function monotributoAlertKind(model:MonotributoModel):MonotributoAlertKind|null {
  const recat=model.recats[0];
  if(!model.alert)return recat?.closed&&recat.change==='down'&&!recat.partial?'lower':null;
  if(model.actual12>model.cap)return 'over';
  if(recat?.closed&&recat.value>model.cap)return 'recat';
  if(model.alertReason==='cross'&&model.cross)return 'cross';
  return 'near';
}

// Lo primero que se dice en la pantalla, siempre sobre la recategorización que viene.
// exit: pasó el tope de la K (la ley lo deja afuera desde ese día). out / up / down / same: ya cerraron sus meses.
// over: faltan días pero ya vendió más que el tope. tight: al ritmo esperado lo pasa. room: tiene margen.
export type MonotributoAdvice='exit'|'out'|'up'|'down'|'same'|'over'|'tight'|'room';
export function monotributoAdvice(model:MonotributoModel,table=MONOTRIBUTO_TABLE):MonotributoAdvice {
  const recat=model.recats[0];
  if(categoryFor(model.actual12,table)===null)return 'exit';
  if(recat.closed)return recat.change;
  return recat.room<0?'over':recat.value>model.cap?'tight':'room';
}
// Color y texto corto de arriba: usa los mismos límites que el aviso del Dashboard.
export type MonotributoStatus='over'|'recat'|'cross'|'near'|'calm';
export function monotributoStatus(model:MonotributoModel):MonotributoStatus {
  const kind=monotributoAlertKind(model);
  if(kind&&kind!=='lower')return kind;
  return model.cross?'cross':'calm';
}
export const lastDay=(month:string)=>`${month}-${daysInMonth(month)}`;
export const daysBetween=(from:string,to:string)=>Math.round((Date.parse(`${to}T12:00:00Z`)-Date.parse(`${from}T12:00:00Z`))/86_400_000);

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
