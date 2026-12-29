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
    // Se nombran todas las métricas pasadas, de la peor a la menos mala (no solo una).
    const over=counted.filter(metric=>metric.state==='over').sort((a,b)=>(b.rate||0)/(b.limit||1)-(a.rate||0)/(a.limit||1));
    if(!over.length)return `Tus números ya están dentro del ${COLOR_NAMES[target]}: Mercado Libre actualiza el color todos los días.`;
    const [worst,...rest]=over;
    const others=rest.map(metric=>`tus ${NOUNS[metric.key][1]} a ${pct(metric.limit||0)}`);
    return `Para subir a ${COLOR_NAMES[target]}, tus ${NOUNS[worst.key][1]} tienen que bajar a ${pct(worst.limit||0)} o menos de tus ventas${others.length?`, y ${joinEs(others)}`:''}.`;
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

const joinEs=(parts:string[])=>parts.length<2?parts.join(''):`${parts.slice(0,-1).join(', ')} y ${parts[parts.length-1]}`;

// Cuánto falta para que una métrica pasada vuelva al límite: ventas nuevas sin ese problema.
// Con V casos sobre B ventas y un máximo L, hacen falta B' ventas con V/B' ≤ L → B' = ⌈V/L⌉.
export function salesToLimit(value:number|null,base:number|null,limit:number|null) {
  if(value===null||base===null||limit===null||limit<=0||value<=0)return 0;
  return Math.max(0,Math.ceil(value/limit-1e-9)-base);
}

export type ReputationGoal={key:MetricKey;label:string;value:number|null;rate:number|null;base:number|null;limit:number;state:'over'|'ok'|'not_counted'|'unknown';missing:number;progress:number;period:string|null};
// next: la frase de cuántas ventas faltan para subir de color (Rojo y Naranja), si se puede calcular.
export type ReputationAlert={tone:'red'|'orange'|'risk';color:ColorId;target:ColorId|null;title:string;sub:string;goals:ReputationGoal[];next?:string|null};

// Aviso del Dashboard y de Despachos. Rojo y Naranja avisan siempre (cuánto falta para subir un
// color); los demás colores, solo si están por bajar (reputationAtRisk). Verde claro no tiene
// límites propios en la tabla de Mercado Libre: se mide contra los del amarillo.
export function reputationAlert(stored:StoredReputation|null,site:string|null):ReputationAlert|null {
  if(!stored||site&&site!=='MLA')return null;
  const view=reputationView(stored,site);
  const effective=view.realColor||view.color;
  if(effective==='gray')return null;
  const goalsFor=(limits:Limits)=>view.metrics.map(metric=>{
    const raw=stored.metrics[metric.key],limit=limits[metric.key],base=metric.base;
    const counted=!(base!==null&&base<MIN_SALES&&metric.key!=='cancellations');
    const state:ReputationGoal['state']=!counted?'not_counted':raw.rate===null?'unknown':raw.rate>limit+1e-9?'over':'ok';
    const missing=state==='over'?salesToLimit(raw.value,base,limit):0;
    const progress=state==='over'?(base!==null&&base+missing>0?base/(base+missing):0):raw.rate!==null?Math.min(1,raw.rate/limit):0;
    return {key:metric.key,label:metric.label,value:raw.value,rate:raw.rate,base,limit,state,missing,progress,period:raw.period};
  });
  if(effective==='red'||effective==='orange') {
    const target:ColorId=effective==='red'?'orange':'yellow';
    const goals=goalsFor(effective==='red'?MLA_LIMITS.orange:MLA_LIMITS.yellow);
    const over=goals.filter(goal=>goal.state==='over').sort((a,b)=>b.missing-a.missing);
    const title=`Mercado Libre: tu reputación está en ${COLOR_LABELS[effective]}`;
    if(!over.length)return {tone:effective,color:effective,target,title,sub:`Tus números ya están dentro del ${COLOR_NAMES[target]}: Mercado Libre actualiza el color todos los días.`,goals};
    const detail=joinEs(over.map(goal=>`${NOUNS[goal.key][1]} ${formatRate(goal.rate)} (máximo ${pct(goal.limit)})`));
    const start=over.length===1?`Tenés los ${NOUNS[over[0].key][1]} pasados del límite: ${formatRate(over[0].rate)} (máximo ${pct(over[0].limit)}).`:`Tenés ${over.length} cosas pasadas del límite: ${detail}.`;
    const needed=over[0].missing;
    const names=over.map(goal=>NOUNS[goal.key][1]),without=names.length<2?names.join(''):`${names.slice(0,-1).join(', ')} ni ${names[names.length-1]}`;
    const next=needed>0?`Con unas ${needed} ${needed===1?'venta':'ventas'} sin ${without} subís a ${COLOR_LABELS[target]}.`:null;
    return {tone:effective,color:effective,target,title,sub:next?`${start} ${next}`:start,goals,next};
  }
  const risk=reputationAtRisk(stored,site);
  if(effective==='light_green') {
    // Sin tabla propia: avisa si alguna métrica pasó (o está a un caso de pasar) el límite del amarillo.
    const goals=goalsFor(MLA_LIMITS.yellow);
    const near=goals.find(goal=>goal.state==='over'||goal.state==='ok'&&goal.base!==null&&goal.value!==null&&Math.floor(goal.limit*goal.base+1e-9)-goal.value<=1);
    if(!near)return null;
    return {tone:'risk',color:effective,target:'yellow',title:'Mercado Libre: cuidá tu reputación',sub:near.state==='over'?`Tus ${NOUNS[near.key][1]} pasaron el límite del amarillo (${pct(near.limit)}): si no bajan, vas a bajar de color.`:`${near.key==='cancellations'?'Una cancelación más':near.key==='claims'?'Un reclamo más':'Un despacho con demora más'} y podés bajar de Verde claro.`,goals};
  }
  if(!risk||view.mode!=='keep'||!view.target)return null;
  const limits=view.target==='green'?MLA_LIMITS.green:view.target==='yellow'?MLA_LIMITS.yellow:MLA_LIMITS.orange;
  return {tone:'risk',color:effective,target:view.target,title:'Mercado Libre: cuidá tu reputación',sub:risk,goals:goalsFor(limits)};
}

// Días que mira Mercado Libre para reclamos y cancelaciones ("60 days", "365 days"); 60 si no lo dice.
export function reputationPeriodDays(stored:StoredReputation|null) {
  const days=(['claims','cancellations'] as MetricKey[]).map(key=>{const match=/^(\d+)\s*(day|month)/i.exec(stored?.metrics[key]?.period||'');return match?Number(match[1])*(match[2].toLowerCase()==='month'?30:1):0;});
  const value=Math.max(...days);
  return value>0&&value<=730?value:60;
}

// Motivo del reclamo según el reason_id de Mercado Libre: empieza con PNR (no le llegó), PDD (distinto
// o con fallas) o CS (pidió cancelar). Otro código no se traduce.
export function claimReasonLabel(reasonId:string|null|undefined) {
  const code=(reasonId||'').toUpperCase();
  return code.startsWith('PNR')?'no le llegó el producto':code.startsWith('PDD')?'el producto es distinto o vino con fallas':code.startsWith('CS')?'pidió cancelar la compra':null;
}
export type ClaimCause='missing'|'faulty';
export type HurtSale={orderId:string;title:string|null;date:string;total:number;kind:'claim'|'cancelled'|'refund';open:boolean;cause:ClaimCause|null;reason:string|null;refunded:boolean};
type HurtRow={external_order_id:string;item_name:string|null;source_created_at:string;total:number;status:string;payment_status:string};
// Mercado Libre anota también las cancelaciones como un "reclamo" (cancel_sale): acá se separan, porque para la
// reputación son dos cuentas distintas.
export function hurtSale(row:HurtRow,claims:Array<{status:string;type:string;reason?:string|null}>):HurtSale {
  const real=claims.filter(claim=>claim.type!=='cancel_sale'),codes=real.map(claim=>(claim.reason||'').toUpperCase());
  const cause:ClaimCause|null=codes.some(code=>code.startsWith('PDD'))?'faulty':codes.some(code=>code.startsWith('PNR'))?'missing':null;
  return {orderId:String(row.external_order_id),title:row.item_name,date:String(row.source_created_at),total:Number(row.total||0),kind:real.length?'claim':row.status==='cancelled'?'cancelled':'refund',open:real.some(claim=>claim.status==='opened'),cause,reason:real.map(claim=>claimReasonLabel(claim.reason)).find(Boolean)||null,refunded:['refunded','partially_refunded','charged_back'].includes(row.payment_status)};
}

// Las que mueven la reputación, separadas: reclamos (primero los abiertos, que todavía se pueden contestar) y
// canceladas. leaves: el día en que la venta sale del período que mide Mercado Libre y deja de contar.
export type HurtListed=HurtSale&{leaves:string};
export function hurtLists(sales:HurtSale[],periodDays:number) {
  const listed=[...sales].sort((a,b)=>Number(b.open)-Number(a.open)||b.date.localeCompare(a.date)).map(sale=>({...sale,leaves:new Date(Date.parse(sale.date)+periodDays*86_400_000).toISOString()}));
  const claims=listed.filter(sale=>sale.kind==='claim'),cancelled=listed.filter(sale=>sale.kind==='cancelled'),ends=claims.map(sale=>sale.leaves).sort();
  return {claims,cancelled,firstLeaves:ends[0]||null,lastLeaves:ends[ends.length-1]||null};
}

// "Qué hacer ahora": consejos según el motivo real, del más urgente al menos. key: para guardar el tilde; cambia si
// cambia la situación (otro reclamo, un reclamo más del mismo producto) y así el consejo vuelve a aparecer.
export type ReputationTip={key:string;title:string;detail:string;orderId?:string};
export function reputationTips(alert:ReputationAlert,sales:HurtSale[]):ReputationTip[] {
  const tips:ReputationTip[]=[];
  const goal=(key:MetricKey)=>alert.goals.find(item=>item.key===key);
  const claimed=sales.filter(sale=>sale.kind==='claim'),named=(sale:HurtSale)=>(sale.title||'Venta de Mercado Libre').trim();
  for(const sale of claimed.filter(item=>item.open).slice(0,3))tips.push({key:`open:${sale.orderId}`,title:`Respondé el reclamo abierto de «${named(sale)}»`,detail:'Contestale al comprador cuanto antes, así lo resuelven entre ustedes sin que intervenga Mercado Libre.',orderId:sale.orderId});
  const byProduct=new Map<string,HurtSale[]>();
  for(const sale of claimed)byProduct.set(named(sale),[...byProduct.get(named(sale))||[],sale]);
  const [title,repeated]=[...byProduct].sort((a,b)=>b[1].length-a[1].length)[0]||['',[]];
  if(repeated.length>=2) {
    const refunded=repeated.filter(sale=>sale.refunded).length;
    tips.push({key:`repeat:${repeated.length}:${title}`.slice(0,200),title:`Pausá «${title}» y revisá por qué lo reclaman`,detail:`${repeated.length} ventas con reclamo${refunded?` · ${refunded} con reembolso`:''} · $ ${Math.round(repeated.reduce((sum,sale)=>sum+sale.total,0)).toLocaleString('es-AR')}.`});
  }
  const claims=goal('claims'),cancellations=goal('cancellations'),delayed=goal('delayed');
  if(claims&&(claims.state==='over'||claims.progress>=0.8)) {
    const faulty=claimed.filter(sale=>sale.cause==='faulty').length,missing=claimed.filter(sale=>sale.cause==='missing').length;
    if(faulty)tips.push({key:`faulty:${faulty}`,title:'Revisá cada producto antes de embalarlo',detail:`Reclamos porque llegó distinto o con fallas: ${faulty} de ${claimed.length}. Fijate también que las fotos y la descripción muestren justo lo que mandás.`});
    if(missing)tips.push({key:`missing:${missing}`,title:'Revisá los envíos que no llegan',detail:`Reclamos porque no le llegó al comprador: ${missing} de ${claimed.length}. Controlá la dirección y el embalaje antes de despachar.`});
    tips.push({key:'answer',title:'Respondé cada reclamo nuevo en menos de 24 horas',detail:'Cuanto antes lo resolvés con el comprador, menos chances de que intervenga Mercado Libre.'});
  }
  if(cancellations&&(cancellations.state==='over'||cancellations.progress>=0.8))tips.push({key:'stock',title:'No canceles ventas: que el stock de Mercado Libre sea el real',detail:'Cada venta que cancelás vos cuenta en contra de tu reputación.'});
  if(delayed&&delayed.state==='over')tips.push({key:'late',title:'Despachá antes de la hora límite',detail:`Las demoras están en ${formatRate(delayed.rate)}, con un máximo de ${pct(delayed.limit)}.`});
  else if(delayed&&delayed.state==='ok')tips.push({key:'keep',title:'Seguí despachando en el día',detail:`Las demoras están bien: ${formatRate(delayed.rate)} de un máximo de ${pct(delayed.limit)}.`});
  return tips;
}
