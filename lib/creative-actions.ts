import type { BusinessAlert } from './alerts';
import type { CampaignProfitRow } from './campaign-profit';
import { analyzeCreatives, type CreativeRow } from './creative-analysis';

// Acciones sobre los anuncios de Meta para "Acciones": qué apagar y qué escalar.
// - Mira el mismo período que el resto de la pantalla (periodText lo dice: "en los últimos 7 días", etc.).
// - Cuenta las compras igual que "Ganancia por campaña" (todas las que informa Meta), para no contradecirla.
// - Solo anuncios activos: sobre los pausados no hay nada que hacer.
// - Nunca recomienda subirle presupuesto a un anuncio cuya campaña pierde plata en el período.
// - Con menos de 10 compras no recomienda subir: con tan pocas, el ROAS es casi suerte.
// - La ganancia de cada anuncio es una estimación (ventas atribuidas × margen − gasto), no la ganancia real.
export const MIN_SCALE_PURCHASES=10;
// El presupuesto diario que tiene hoy y cuánto sería un 20 % más.
function budgetStep(ad:CreativeRow,money:(value:number)=>string) {
  const budget=ad.budget;
  return budget?.period==='día'&&budget.amount>0?` Hoy ${budget.level==='conjunto'?'su conjunto':'su campaña'} tiene ${money(budget.amount)} por día: probá con ${money(budget.amount*1.2)}.`:'';
}
export function creativeActions(input:{ads:CreativeRow[];campaigns:CampaignProfitRow[];margin:number|null;averageTicket:number|null;periodText:string;money:(value:number)=>string;stopped?:boolean}):BusinessAlert[] {
  // Con la cuenta frenada los anuncios no se muestran: ni apagar ni subir presupuesto cambia nada.
  if(input.stopped)return [];
  const active=input.ads.filter(ad=>ad.status.toUpperCase()==='ACTIVE');
  const analysis=analyzeCreatives(active,{margin:input.margin,averageTicket:input.averageTicket,clickOnly:false});
  const losingCampaigns=new Set(input.campaigns.filter(row=>row.channel==='meta'&&row.verdict==='pierde').map(row=>row.name));
  const roas=(value:number|null)=>value===null?'—':`${value.toLocaleString('es-AR',{maximumFractionDigits:1})}x`;
  const purchases=(count:number)=>`${Math.round(count)} ${Math.round(count)===1?'compra':'compras'}`;
  const stop=analysis.ads.filter(ad=>ad.verdict==='apagar').sort((a,b)=>b.spend-a.spend).slice(0,3).map((ad):BusinessAlert=>({id:`creativo-${ad.adId}`,kind:'info',icon:'⏸',title:`Apagá el anuncio “${ad.name}”`,detail:`${ad.reason} Gastó ${input.money(ad.spend)} ${input.periodText} con ${purchases(ad.purchases)} según Meta.`,action:'Ver el anuncio',section:'publicidad:creativos',focus:ad.name,amount:{value:ad.spend,label:'gastados'}}));
  const scale=analysis.ads.filter(ad=>ad.verdict==='escalar'&&ad.purchases>=MIN_SCALE_PURCHASES&&!losingCampaigns.has(ad.campaign)).sort((a,b)=>(b.profit||0)-(a.profit||0)).slice(0,2).map((ad):BusinessAlert=>({id:`creativo-${ad.adId}`,kind:'info',icon:'↗',title:`Subile presupuesto a “${ad.name}”`,detail:`Gana bien por encima de tu equilibrio: ROAS ${roas(ad.roas)} contra ${roas(analysis.breakEven)}, con ${purchases(ad.purchases)}. Dejó ${input.money(ad.profit||0)} de ganancia estimada ${input.periodText}.${budgetStep(ad,input.money)}`,action:'Ver el anuncio',section:'publicidad:creativos',focus:ad.name,amount:{value:ad.profit||0,label:'de ganancia estimada'}}));
  return [...stop,...scale];
}

// Rango de fechas para consultar los creativos: el mismo período del panel (días o desde/hasta),
// nunca más de un año ni después de hoy. Sin datos válidos, los últimos 30 días.
const DAY=86400000;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const shift=(date:string,days:number)=>new Date(Date.parse(`${date}T00:00:00Z`)+days*DAY).toISOString().slice(0,10);
export function creativeRange(params:{days?:string|null;start?:string|null;end?:string|null},today:string) {
  const {start,end}=params;
  if(start&&end&&DATE.test(start)&&DATE.test(end)&&Number.isFinite(Date.parse(start))&&Number.isFinite(Date.parse(end))) {
    const until=end>today?today:end;
    if(start<=until&&(Date.parse(until)-Date.parse(start))/DAY<=366)return {since:start,until,days:Math.round((Date.parse(until)-Date.parse(start))/DAY)+1,custom:true};
  }
  const requested=Math.round(Number(params.days||30));
  const days=requested>=1&&requested<=366?requested:30;
  return {since:shift(today,-(days-1)),until:today,days,custom:false};
}

// El período de los creativos: la consulta a Meta acepta un rango de fechas o los últimos N días.
export function creativePeriodText(days:number,custom:boolean) {
  return custom?'en el período elegido':days===1?'hoy':`en los últimos ${days} días`;
}
