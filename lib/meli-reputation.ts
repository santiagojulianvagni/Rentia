// Reputación de Mercado Libre: color actual y las tres métricas que la mueven (reclamos,
// cancelaciones y despachos con demora), con el límite de cada color.
// Datos: GET /users/{id} → seller_reputation (level_id, power_seller_status, real_level,
// protection_end_date, metrics.sales/claims/delayed_handling_time/cancellations con period, rate
// y value; si el vendedor está protegido, los datos reales vienen en excluded.real_value/real_rate).
// Límites: tabla de Argentina (MLA) de la documentación oficial "Reputación de vendedores".

type Raw=Record<string,unknown>;
const record=(value:unknown):Raw=>value&&typeof value==='object'&&!Array.isArray(value)?value as Raw:{};
const num=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:typeof value==='string'&&value.trim()&&Number.isFinite(Number(value))?Number(value):null;
const text=(value:unknown)=>typeof value==='string'&&value.trim()?value.trim():null;

export type MetricKey='claims'|'cancellations'|'delayed';
export type ColorId='green'|'light_green'|'yellow'|'orange'|'red'|'gray';
type Limits=Record<MetricKey,number>;

// Proporción máxima de ventas afectadas para cada color (MLA).
export const MLA_LIMITS:{leaders:Limits;green:Limits;yellow:Limits;orange:Limits}={
  leaders:{claims:0.01,cancellations:0.005,delayed:0.08},
  green:{claims:0.015,cancellations:0.01,delayed:0.10},
  yellow:{claims:0.03,cancellations:0.025,delayed:0.15},
  orange:{claims:0.06,cancellations:0.03,delayed:0.22},
};
// Mercado Libre empieza a contar reclamos y demoras desde 10 ventas.
const MIN_SALES=10;

const LEVELS:Record<string,ColorId>={'5_green':'green','4_light_green':'light_green','3_yellow':'yellow','2_orange':'orange','1_red':'red'};
const REAL:Record<string,ColorId>={green:'green',light_green:'light_green',yellow:'yellow',orange:'orange',red:'red'};
export const COLOR_LABELS:Record<ColorId,string>={green:'Verde',light_green:'Verde claro',yellow:'Amarillo',orange:'Naranja',red:'Rojo',gray:'Sin color todavía'};
const COLOR_NAMES:Record<ColorId,string>={green:'verde',light_green:'verde claro',yellow:'amarillo',orange:'naranja',red:'rojo',gray:'gris'};
export const METRIC_LABELS:Record<MetricKey,string>={claims:'Reclamos',cancellations:'Cancelaciones',delayed:'Despachos con demora'};
const NOUNS:Record<MetricKey,[string,string]>={claims:['reclamo','reclamos'],cancellations:['cancelación','cancelaciones'],delayed:['despacho con demora','despachos con demora']};
const API_KEYS:Record<MetricKey,string>={claims:'claims',cancellations:'cancellations',delayed:'delayed_handling_time'};

export type StoredReputation={level:string|null;realLevel:string|null;powerSeller:string|null;protectedUntil:string|null;salesCompleted:number|null;salesPeriod:string|null;metrics:Record<MetricKey,{value:number|null;rate:number|null;period:string|null;real:boolean}>};

// Se guarda solo lo necesario, nunca la respuesta entera del usuario.
export function readMeliReputation(user:unknown):StoredReputation|null {
  const reputation=record(record(user).seller_reputation);
  if(!Object.keys(reputation).length)return null;
  const metrics=record(reputation.metrics),sales=record(metrics.sales);
  const metric=(key:MetricKey)=>{
    const raw=record(metrics[API_KEYS[key]]),excluded=record(raw.excluded);
    const realValue=num(excluded.real_value),realRate=num(excluded.real_rate);
    const real=realValue!==null||realRate!==null;
    return {value:real?realValue:num(raw.value),rate:real?realRate:num(raw.rate),period:text(raw.period),real};
  };
  return {level:text(reputation.level_id),realLevel:text(reputation.real_level),powerSeller:text(reputation.power_seller_status),protectedUntil:text(reputation.protection_end_date),salesCompleted:num(sales.completed),salesPeriod:text(sales.period),metrics:{claims:metric('claims'),cancellations:metric('cancellations'),delayed:metric('delayed')}};
}

export type MetricView={key:MetricKey;label:string;value:number|null;rate:number|null;limit:number|null;base:number|null;remaining:number|null;state:'ok'|'tight'|'over'|'not_counted'|'unknown';period:string|null};
export type ReputationView={color:ColorId;colorLabel:string;realColor:ColorId|null;powerSeller:string|null;protectedUntil:string|null;mode:'keep'|'climb'|'none';target:ColorId|null;metrics:MetricView[];headline:string};

const pct=(value:number)=>`${(value*100).toLocaleString('es-AR',{maximumFractionDigits:1})} %`;
const noun=(key:MetricKey,count:number)=>NOUNS[key][count===1?0:1];

// Sobre cuántas ventas se calcula cada métrica: value/rate si hay casos; si no, las ventas del
// mismo período. Es la cuenta con las ventas de hoy: cada venta nueva agranda el margen.
function baseOf(metric:StoredReputation['metrics'][MetricKey],stored:StoredReputation) {
  if(metric.value!==null&&metric.rate!==null&&metric.value>0&&metric.rate>0)return Math.round(metric.value/metric.rate);
  if(stored.salesCompleted!==null&&metric.period&&metric.period===stored.salesPeriod)return stored.salesCompleted;
  return null;
}

export function reputationView(stored:StoredReputation,site:string|null='MLA'):ReputationView {
  const color=(stored.level&&LEVELS[stored.level])||'gray';
  const realColor=stored.realLevel?REAL[stored.realLevel]||null:null;
  // El color que manda es el real (si está protegido, el que va a tener cuando termine la protección).
  const effective=realColor||color;
  const limitsKnown=!site||site==='MLA';
  const mode:ReputationView['mode']=!limitsKnown||effective==='gray'?'none':effective==='light_green'||effective==='red'?'climb':'keep';
  const target:ColorId|null=mode==='none'?null:effective==='light_green'?'green':effective==='red'?'orange':effective;
  const limits=target==='green'?MLA_LIMITS.green:target==='yellow'?MLA_LIMITS.yellow:target==='orange'?MLA_LIMITS.orange:null;
  const metrics:MetricView[]=(['claims','cancellations','delayed'] as MetricKey[]).map(key=>{
    const metric=stored.metrics[key],base=baseOf(metric,stored),limit=limits?limits[key]:null;
    let state:MetricView['state']='unknown',remaining:number|null=null;
    if(base!==null&&base<MIN_SALES&&key!=='cancellations')state='not_counted';
    else if(limit!==null&&metric.rate!==null) {
      if(base!==null&&metric.value!==null)remaining=Math.max(0,Math.floor(limit*base+1e-9)-metric.value);
      state=metric.rate>limit+1e-9?'over':metric.rate>=limit*0.8||remaining!==null&&remaining<=2?'tight':'ok';
      if(state==='over')remaining=0;
    }
    return {key,label:METRIC_LABELS[key],value:metric.value,rate:metric.rate,limit,base,remaining,state,period:metric.period};
  });
  return {color,colorLabel:COLOR_LABELS[color],realColor:realColor&&realColor!==color?realColor:null,powerSeller:stored.powerSeller,protectedUntil:stored.protectedUntil,mode,target,metrics,headline:headline(mode,effective,target,metrics)};
}

function headline(mode:ReputationView['mode'],color:ColorId,target:ColorId|null,metrics:MetricView[]) {
  if(color==='gray')return 'Todavía no tenés color: Mercado Libre empieza a medir la reputación después de tus primeras 10 ventas.';
  if(mode==='none'||!target)return 'Estos son los números con los que Mercado Libre calcula tu reputación.';
  const counted=metrics.filter(metric=>metric.state!=='not_counted'&&metric.state!=='unknown');
  if(mode==='climb') {
    const worst=counted.filter(metric=>metric.state==='over').sort((a,b)=>(b.rate||0)/(b.limit||1)-(a.rate||0)/(a.limit||1))[0];
    if(!worst)return `Tus números ya están dentro del ${COLOR_NAMES[target]}: Mercado Libre actualiza el color todos los días.`;
    return `Para subir a ${COLOR_NAMES[target]}, tus ${NOUNS[worst.key][1]} tienen que bajar a ${pct(worst.limit||0)} o menos de tus ventas.`;
  }
  const over=counted.find(metric=>metric.state==='over');
  if(over)return `Pasaste el límite de ${NOUNS[over.key][1]} del ${COLOR_NAMES[target]}: si no baja, vas a bajar de color.`;
  const closest=counted.filter(metric=>metric.remaining!==null).sort((a,b)=>a.remaining!-b.remaining!)[0];
  if(!closest)return `Tus métricas están dentro de los límites del ${COLOR_NAMES[target]}.`;
  if(closest.remaining===0)return `Estás justo en el límite de ${NOUNS[closest.key][1]}: ${closest.key==='cancellations'?'una más':'uno más'} y podés bajar de color.`;
  return `Te ${closest.remaining===1?'queda':'quedan'} ${closest.remaining} ${noun(closest.key,closest.remaining!)} antes de bajar de color.`;
}

// Texto de cada métrica para la tarjeta: "Te quedan 2" / "En el límite" / "Pasaste el límite".
export function metricHint(metric:MetricView,mode:ReputationView['mode']) {
  if(metric.state==='not_counted')return 'Todavía no cuenta: se mide desde 10 ventas';
  if(metric.limit===null)return '';
  if(mode==='climb')return metric.state==='over'?`Para subir: hasta ${pct(metric.limit)}`:'Dentro del límite para subir';
  if(metric.state==='over')return 'Pasaste el límite';
  if(metric.remaining===null)return `Límite: ${pct(metric.limit)}`;
  if(metric.remaining===0)return 'Estás en el límite';
  return `Te ${metric.remaining===1?'queda':'quedan'} ${metric.remaining} antes de bajar`;
}

export const formatRate=(rate:number|null)=>rate===null?'—':pct(rate);

// Lo guardado en la base, validado otra vez antes de usarlo.
export function readStoredReputation(json:string|null):StoredReputation|null {
  if(!json)return null;
  try {
    const value=JSON.parse(json) as StoredReputation;
    if(!value||typeof value!=='object'||!value.metrics)return null;
    for(const key of ['claims','cancellations','delayed'] as MetricKey[])if(!value.metrics[key])return null;
    return value;
  }catch{return null;}
}

// Reputación en riesgo (para el aviso del Dashboard): le queda 1 o ninguno antes de bajar de
// color, o ya pasó un límite. Devuelve el mensaje a mostrar, o null si está tranquila.
export function reputationAtRisk(stored:StoredReputation|null,site:string|null) {
  if(!stored)return null;
  const view=reputationView(stored,site);
  if(view.mode!=='keep')return null;
  return view.metrics.some(metric=>metric.state==='over'||metric.state!=='not_counted'&&metric.remaining!==null&&metric.remaining<=1)?view.headline:null;
}
