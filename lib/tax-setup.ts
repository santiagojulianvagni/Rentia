// Impuestos de la tienda. El % por venta es uno solo (store_settings.tax_percent) y lo aplica
// lib/cost-engine.ts a cada orden. Acá está lo que lo rodea: si la tienda ya confirmó que no paga
// impuestos por venta, el historial cuando elige «Solo desde hoy», el impacto en la ganancia y la
// carga guiada por provincia e inscripción. Las tasas por provincia son valores de referencia que
// la tienda puede cambiar: no son un dato legal y Rentia no reemplaza al contador.

export type TaxPeriod={until:string;percent:number}; // % que se aplicó a las ventas anteriores a «until» (ISO)
export type TaxStatus='pending'|'zero'|'loaded';
// Lo que el panel necesita en cada período: el estado y la base sobre la que se cobra el % por venta
// (facturación de las órdenes cobradas, sin locales físicos ni ventas externas, que tienen su propio %).
export type TaxSetupView={status:TaxStatus;percent:number;confirmedAt:string|null;snoozedUntil:string|null;base:number;current:number;orders:number};

const time=(value:string|Date)=>value instanceof Date?value.getTime():Date.parse(value);
const round4=(value:number)=>Math.round(value*10000)/10000;

export function parseTaxHistory(value:unknown):TaxPeriod[] {
  let raw=value;
  if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{return [];}}
  if(!Array.isArray(raw))return [];
  return raw.flatMap(row=>{
    const until=typeof row?.until==='string'?row.until:'',percent=Number(row?.percent);
    return until&&Number.isFinite(Date.parse(until))&&Number.isFinite(percent)&&percent>=0&&percent<=100?[{until,percent}]:[];
  }).sort((a,b)=>Date.parse(a.until)-Date.parse(b.until));
}

// % de impuestos de una venta según su fecha: el del período del historial en que cae, o el actual.
export function taxPercentAt(current:number,history:TaxPeriod[]|null|undefined,date:string|Date) {
  if(!history?.length)return current;
  const at=time(date);
  if(!Number.isFinite(at))return current;
  for(const period of history)if(at<Date.parse(period.until))return period.percent;
  return current;
}

// «Solo desde hoy»: las ventas anteriores a «until» quedan con el % que tenían (el que valía justo antes).
// Dos cambios el mismo día no pisan el historial: el corte de ese día ya está guardado.
export function taxHistoryAfterChange(history:TaxPeriod[],current:number,next:number,until:string):TaxPeriod[] {
  const cut=Date.parse(until),kept=history.filter(period=>Date.parse(period.until)<=cut);
  if(kept.some(period=>Date.parse(period.until)===cut))return kept;
  const before=taxPercentAt(current,history,new Date(cut-1));
  if(before===next)return kept;
  return [...kept,{until,percent:before}].slice(-60);
}

export function taxStatus(percent:number,confirmedAt:string|null|undefined):TaxStatus {
  return percent>0?'loaded':confirmedAt?'zero':'pending';
}

export function taxSetupView(settings:Record<string,unknown>|null|undefined,totals:{revenue:number;taxes:number;orders:number}):TaxSetupView {
  const percent=Math.max(0,Number(settings?.tax_percent||0));
  const confirmedAt=settings?.tax_zero_confirmed_at?String(settings.tax_zero_confirmed_at):null;
  const snoozedUntil=settings?.tax_notice_snoozed_until?String(settings.tax_notice_snoozed_until):null;
  return {status:taxStatus(percent,confirmedAt),percent,confirmedAt,snoozedUntil,base:Number(totals.revenue||0),current:Number(totals.taxes||0),orders:Number(totals.orders||0)};
}

// El aviso corto se puede cerrar por 30 días.
export const TAX_SNOOZE_DAYS=30;
export const taxNoticeVisible=(setup:Pick<TaxSetupView,'status'|'snoozedUntil'>|null|undefined,now=Date.now())=>Boolean(setup&&setup.status==='pending'&&!(setup.snoozedUntil&&Date.parse(setup.snoozedUntil)>now));

// Mail del lunes: el aviso corto con el % de ejemplo, si los impuestos siguen sin confirmar.
export const EXAMPLE_TAX_PERCENT=3.5;
export function weeklyTaxNote(setup:TaxSetupView|null|undefined,profit:number,now=Date.now(),rate=EXAMPLE_TAX_PERCENT) {
  if(!taxNoticeVisible(setup,now)||!setup!.base)return null;
  return {rate,profitWith:profitWithTaxRate(profit,setup!.base,setup!.current,rate)};
}

// Aviso del Dashboard: el % que la tienda escribe («3,5») y guarda con un clic. Va de 0 a 30 %.
export const QUICK_TAX_MAX=30;
export const QUICK_TAX_PRESETS=[1.5,3,3.5,4,5];
export function parseQuickTaxPercent(text:string) {
  const value=Number(String(text).replace(/[^\d,.]/g,'').replace(',','.'));
  return Number.isFinite(value)?Math.min(QUICK_TAX_MAX,Math.max(0,value)):0;
}
// Lo que se ve en la casilla mientras se escribe: solo números y una coma (el punto pasa a coma), hasta
// dos decimales; si se pasa de 30 queda en 30.
export function cleanQuickTaxText(text:string) {
  const [whole='',...rest]=String(text).replace(/[^\d,.]/g,'').replace(/\./g,',').split(',');
  const digits=whole.replace(/^0+(?=\d)/,'').slice(0,2);
  const clean=rest.length?`${digits||'0'},${rest.join('').slice(0,2)}`:digits;
  return Number(clean.replace(',','.'))>QUICK_TAX_MAX?String(QUICK_TAX_MAX):clean;
}
export const quickTaxText=(value:number)=>value.toLocaleString('es-AR',{maximumFractionDigits:2,useGrouping:false});
// Las dos barras del aviso: lo que muestra hoy (llena) y cuánto queda con el % escrito (en % del ancho).
export function quickTaxCompare(profit:number,base:number,currentTaxes:number,percent:number) {
  const tax=base*Math.max(0,percent)/100,after=profitWithTaxRate(profit,base,currentTaxes,percent);
  return {tax,after,losing:after<0,afterWidth:profit>0?Math.max(0,Math.min(100,after/profit*100)):0};
}

// Ganancia si el % por venta fuera otro: se devuelven los impuestos que ya se restaron en la base y se
// resta el nuevo %. Sirve para el aviso («con 3,5 % de Ingresos Brutos…») y para la carga guiada.
export function profitWithTaxRate(profit:number,base:number,currentTaxes:number,percent:number) {
  return profit+currentTaxes-base*Math.max(0,percent)/100;
}

// Simuladores: con los impuestos sin confirmar se puede sumar un % de ejemplo a la tasa del canal.
// Confirmados o cargados, se usa la tasa real (no se suma nada).
export function simulatedTaxRate(taxRate:number,status:TaxStatus|null|undefined,examplePercent:number,addExample:boolean) {
  return taxRate+(status==='pending'&&addExample?Math.max(0,examplePercent)/100:0);
}

// Estado de resultados estimado con otro %(solo para mirar: no se guarda ni sale en el PDF).
export function metricsWithTaxRate<T extends {taxes:number;profitBeforeAds:number;profit:number}>(metrics:T,base:number,currentTaxes:number,percent:number):T {
  const delta=base*Math.max(0,percent)/100-currentTaxes;
  return {...metrics,taxes:metrics.taxes+delta,profitBeforeAds:metrics.profitBeforeAds-delta,profit:metrics.profit-delta};
}

// ---------- Carga guiada ----------
export type TaxRegime='mono'|'ri';
// Tasa habitual de Ingresos Brutos para comercio y si el monotributo suele traerlo incluido en la cuota
// (monotributo unificado). Son sugerencias para empezar: la tienda las cambia y las revisa con su contador.
export const TAX_PROVINCES:Array<{key:string;name:string;iibb:number;monoIncluded:boolean}>=[
  {key:'caba',name:'Ciudad de Buenos Aires',iibb:3,monoIncluded:true},
  {key:'pba',name:'Provincia de Buenos Aires',iibb:3.5,monoIncluded:true},
  {key:'cba',name:'Córdoba',iibb:4.75,monoIncluded:true},
  {key:'sfe',name:'Santa Fe',iibb:3.6,monoIncluded:true},
  {key:'mza',name:'Mendoza',iibb:3,monoIncluded:true},
  {key:'er',name:'Entre Ríos',iibb:3.5,monoIncluded:true},
  {key:'tuc',name:'Tucumán',iibb:3.5,monoIncluded:false},
  {key:'otra',name:'Otra provincia',iibb:3.5,monoIncluded:false},
];
export const taxProvince=(key:string|null|undefined)=>TAX_PROVINCES.find(item=>item.key===key)||TAX_PROVINCES[1];
export const BANK_TAX_PERCENT=0.6; // impuesto a los créditos bancarios («impuesto al cheque»)
export const SALES_IVA=0.21;       // Ingresos Brutos de un responsable inscripto se paga sobre la venta sin IVA

export type GuidedTaxInput={regime:TaxRegime;province:string;iibbRate:number;convenio:boolean;bank:boolean;iibbIncluded:boolean;cuota:number;iibbMonthly:number};
export type GuidedTaxPlan={perSalePercent:number;iibbPercent:number;bankPercent:number;cuota:number;iibbMonthly:number};

// Lo que se guarda: un % por venta (Ingresos Brutos sin IVA + crédito bancario) y los gastos fijos del mes.
export function guidedTaxPlan(input:GuidedTaxInput):GuidedTaxPlan {
  const bankPercent=input.bank?BANK_TAX_PERCENT:0;
  const iibbPercent=input.regime==='ri'?round4(Math.max(0,Math.min(20,input.iibbRate))/(1+SALES_IVA)):0;
  const cuota=input.regime==='mono'?Math.max(0,Math.round(input.cuota)):0;
  const iibbMonthly=input.regime==='mono'&&!input.iibbIncluded?Math.max(0,Math.round(input.iibbMonthly)):0;
  return {perSalePercent:round4(iibbPercent+bankPercent),iibbPercent,bankPercent,cuota,iibbMonthly};
}

export type GuidedPreviewLine={key:'iibb'|'bank'|'cuota'|'iibbMonthly';amount:number};
// Cómo cambia la ganancia de un período con lo que se está cargando. monthShare lleva un monto
// mensual a los días del período; fixedNow son los gastos fijos de la carga guiada que ya se restan.
// El margen va sobre la facturación del período (revenue); el % por venta, sobre la base de las órdenes.
export function guidedTaxPreview(plan:GuidedTaxPlan,period:{profit:number;revenue:number;base:number;currentTaxes:number;orders:number},fixedNow:{cuota:number;iibbMonthly:number},monthShare:(amount:number)=>number) {
  const lines:GuidedPreviewLine[]=[];
  if(plan.iibbPercent)lines.push({key:'iibb',amount:period.base*plan.iibbPercent/100});
  if(plan.cuota)lines.push({key:'cuota',amount:monthShare(plan.cuota)});
  if(plan.iibbMonthly)lines.push({key:'iibbMonthly',amount:monthShare(plan.iibbMonthly)});
  if(plan.bankPercent)lines.push({key:'bank',amount:period.base*plan.bankPercent/100});
  const total=lines.reduce((sum,line)=>sum+line.amount,0);
  const fixedDelta=monthShare(plan.cuota)-monthShare(fixedNow.cuota)+monthShare(plan.iibbMonthly)-monthShare(fixedNow.iibbMonthly);
  const after=profitWithTaxRate(period.profit,period.base,period.currentTaxes,plan.perSalePercent)-fixedDelta;
  return {lines,total,after,perSaleBefore:period.orders?period.profit/period.orders:null,perSaleAfter:period.orders?after/period.orders:null,marginBefore:period.revenue?period.profit/period.revenue*100:null,marginAfter:period.revenue?after/period.revenue*100:null};
}

// Respuestas guardadas de la carga guiada (para volver a abrirla con lo que se eligió).
export type SavedTaxSetup=GuidedTaxInput&{since:'todo'|'hoy';savedAt:string};
export function parseSavedTaxSetup(value:unknown):SavedTaxSetup|null {
  let raw=value;
  if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{return null;}}
  if(!raw||typeof raw!=='object')return null;
  const row=raw as Record<string,unknown>,number=(key:string)=>Number.isFinite(Number(row[key]))?Number(row[key]):0;
  if(row.regime!=='mono'&&row.regime!=='ri')return null;
  return {regime:row.regime,province:taxProvince(String(row.province||'')).key,iibbRate:number('iibbRate'),convenio:row.convenio===true,bank:row.bank===true,iibbIncluded:row.iibbIncluded!==false,cuota:number('cuota'),iibbMonthly:number('iibbMonthly'),since:row.since==='hoy'?'hoy':'todo',savedAt:String(row.savedAt||'')};
}
