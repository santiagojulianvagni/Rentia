import {getMeliCredentials} from '../db/mercadolibre';
import {chargeNames,chargesControl,chargeTotals,invoicesJob,meliAdsSpend,meliMonthSales,orderCharges,periodCharges,readyPeriods,savedInvoices,type ReadyPeriod,type SavedCharge} from '../db/meli-billing';
import {argentinaDay,argentinaDayStart} from '../lib/local-date';
import {billingCategory,billingPermission,type BillingGroup} from '../lib/meli-billing-data';
import {readInvoicesState} from '../lib/meli-billing-sync';
import {adsByMonth,groupCharges,keeps,lastMonths,looseCharges,monthCharges,type ChargeGroup,type Control,type Keeps,type LooseCharge,type MonthCharges} from '../lib/meli-charges';
import {defaultInvoice,type Invoice,type Perception} from '../lib/meli-invoices';

// Todo lo que muestra Cargos de Mercado Libre: lo que se queda de cada venta, la factura elegida con sus cargos y la
// comparación entre lo facturado y lo que restó Rentia. Solo lee lo guardado.
export type OrderCharge={name:string;amount:number;credit:boolean;date:string|null};
export type ChargesView={
  connected:boolean;today:string;adsOff:boolean;keeps:Keeps|null;months:MonthCharges[];
  // permission: por qué no se puede leer la factura. due: conviene pedirla ahora.
  sync:{updatedAt:string|null;pending:boolean;due:boolean;error:string|null;permission:'reconnect'|'denied'|null};
  invoices:Array<Omit<Invoice,'detail'>>;
  invoice:(Invoice&{complete:boolean;groups:ChargeGroup[];loose:LooseCharge[];otherCurrency:number})|null;
  control:Control|null;order:{id:string;charges:OrderCharge[]}|null;
};
export type ChargesQuery={group?:BillingGroup;period?:string;order?:string};
const EMPTY:ChargesView={connected:false,today:'',adsOff:false,keeps:null,months:[],sync:{updatedAt:null,pending:false,due:false,error:null,permission:null},invoices:[],invoice:null,control:null,order:null};
const DAY=86400000,FRESH_MS=12*3600_000;

const readyFor=(ready:ReadyPeriod[],invoice:Pick<Invoice,'group'|'period'>)=>ready.find(row=>row.g===invoice.group&&row.p===invoice.period)||null;

export async function meliChargesView(userId:string,query:ChargesQuery={},now=Date.now()):Promise<ChargesView> {
  const credentials=await getMeliCredentials(userId),today=argentinaDay(new Date(now).toISOString());
  if(!credentials)return {...EMPTY,today};
  const seller=credentials.external_store_id,months=lastMonths(today,12),from=`${months.at(-1)}-01`,yesterday=argentinaDay(new Date(now-DAY).toISOString());
  const [sales,ads,saved,ready,job]=await Promise.all([meliMonthSales(userId,argentinaDayStart(from)),meliAdsSpend(userId,seller,from),savedInvoices(userId,seller),readyPeriods(userId,seller),invoicesJob(userId)]);
  const spend=ads.off&&!ads.daily.some(row=>row.spend>0)?new Map(months.map(month=>[month,0])):adsByMonth(months,ads.daily,ads.covered,yesterday);
  const rows=monthCharges(sales,spend,months),invoices:Invoice[]=saved.map(({detailAt:_,...row})=>row);
  const chosen=invoices.find(row=>row.group===(query.group||'ML')&&row.period===query.period)||defaultInvoice(query.group?invoices.filter(row=>row.group===query.group):invoices);
  const chosenReady=chosen?readyFor(ready,chosen):null;
  const [totals,names,charges]=await Promise.all([
    chosenReady?chargeTotals(userId,seller,chosenReady):null,ready.length?chargeNames(userId,seller,ready):[],query.order?orderCharges(userId,seller,ready,query.order):[],
  ]);
  const fees=names.filter(name=>['sales','financing'].includes(billingCategory(name))),shipping=names.filter(name=>billingCategory(name)==='shipping');
  const control=fees.length||shipping.length?await chargesControl(userId,seller,ready,{fees,shipping}):null;
  const adsRead=Boolean(chosen&&ads.daily.some(row=>row.date>=chosen.from&&row.date<=chosen.to&&row.spend>0));
  const state=readInvoicesState(job?.state_json,seller),error=state?.error||null,permission=billingPermission(error,credentials.connected_at),updatedAt=state?.completedAt||state?.previousAt||null;
  const busy=Number(job?.lease_expires_at||0)>now,waiting=Boolean(state&&state.retryAt>now&&!(state.error==='mercadolibre_permission_missing'&&Date.parse(credentials.connected_at)>state.retryAt-FRESH_MS));
  return {
    connected:true,today,adsOff:ads.off,keeps:keeps(rows,today),months:rows,
    sync:{updatedAt,pending:!state?.completedAt,due:!busy&&!waiting&&(!state?.completedAt||now-Date.parse(state.completedAt)>FRESH_MS),error,permission},
    invoices:invoices.map(({detail:_,...row})=>row),
    invoice:chosen?{...chosen,complete:Boolean(totals),groups:groupCharges(totals?.lines||chosen.detail?.lines||[]),loose:totals?looseCharges(totals.loose,adsRead):[],otherCurrency:totals?.otherCurrency||0}:null,
    control,order:query.order?{id:query.order,charges:charges.map(orderCharge)}:null,
  };
}
const orderCharge=(row:SavedCharge):OrderCharge=>({name:row.name,amount:row.amountCents,credit:row.direction==='credit',date:row.createdAt?.slice(0,10)||null});

/** Para el Excel: los cargos de una factura, uno por uno, y las percepciones de todas. */
export type ExportCharge={date:string|null;name:string;type:'charge'|'credit'|'unknown';amount:number;currency:string;order:string|null;document:string|null};
export type ChargesExport={charges:ExportCharge[];perceptions:Array<Perception&{group:BillingGroup;from:string;to:string}>};
export async function meliChargesExport(userId:string,group:BillingGroup,period:string):Promise<ChargesExport> {
  const credentials=await getMeliCredentials(userId);if(!credentials)return {charges:[],perceptions:[]};
  const perceptions=(await savedInvoices(userId,credentials.external_store_id)).flatMap(row=>(row.detail?.perceptions||[]).map(item=>({...item,group:row.group,from:row.from,to:row.to})));
  const ready=readyFor(await readyPeriods(userId,credentials.external_store_id),{group,period});
  const charges=ready?(await periodCharges(userId,credentials.external_store_id,ready)).map(row=>({date:row.createdAt?.slice(0,10)||null,name:row.name,type:row.direction,amount:row.amountCents,currency:row.currency,order:row.orderIds.join(', ')||null,document:row.documentNumber})):[];
  return {charges,perceptions};
}
