import type { InvoiceTab, MonthEnd } from '../../lib/invoice-list';

// Tipos y textos que comparten las partes de la pantalla de facturación.
export type Channel='tiendanube'|'shopify'|'mercadolibre';
export type Condition='monotributo'|'responsable_inscripto'|'exento';
export type InvoicingSettings={
  cuit:string;businessName:string;ivaCondition:Condition;address:string|null;pointOfSale:number;grossIncomeId:string|null;activityStart:string|null;
  status:'pending'|'verified'|'delegation_missing'|'point_of_sale_missing'|'point_of_sale_shared'|'taxpayer_problem';statusDetail:string|null;
  mode:'manual'|'auto';channels:Channel[];defaultIvaRate:number;startDate:string;
};
export type InvoiceRow={
  id:number;provider:Channel;orderNumber:string;kind:'factura'|'nota_credito';letter:'B'|'C';pointOfSale:number;number:number|null;saleDate:string;invoiceDate:string|null;totalCents:number;ivaCents:number;
  lines:Array<{description:string;quantity:number;total:number;listTotal?:number}>;status:'draft'|'pending'|'issuing'|'authorized'|'rejected'|'needs_review'|'external'|'skipped';statusDetail:string|null;
  cae:string|null;emailStatus:'sent'|'uploaded'|'no_email'|'unavailable'|'not_applicable'|'failed'|null;hasCreditNote:boolean;creditDue:boolean;
};
export type InvoicingView={
  ready:boolean;environment:'homologacion'|'produccion';rentiaCuit:string;rentiaName:string;connected:Channel[];suggestedCuit?:string|null;settings:InvoicingSettings|null;
  active:boolean;autoAfter:number;authorizedCount:number;ownRates:number;
  summary:{monthCents:number;monthIvaCents:number;monthCount:number;drafts:number;draftCents:number;review:number;sending:number};
  credits:number;monthEnd:MonthEnd|null;months:string[];tab:InvoiceTab;
  list:{counts:Record<InvoiceTab,number>;totalCents:number;page:number;pageSize:number;invoices:InvoiceRow[]};
};

export const CHANNELS:Record<Channel,{label:string;logo:string}>={
  tiendanube:{label:'Tiendanube',logo:'/brands/tiendanube-icon.png'},
  shopify:{label:'Shopify',logo:'/brands/shopify.svg'},
  mercadolibre:{label:'Mercado Libre',logo:'/brands/mercado-libre-icon.png'},
};
export const CONDITION:Record<Condition,string>={monotributo:'Monotributista',responsable_inscripto:'Responsable inscripto',exento:'Exento en IVA'};
export const IVA_OPTIONS:Array<[value:string,label:string]>=[['21','21 %'],['10.5','10,5 %'],['27','27 %'],['5','5 %'],['2.5','2,5 %'],['0','Sin IVA (0 %)']];
export const cents=(value:number)=>`$ ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:0}).format(Math.round(value/100))}`;
export const cuitLabel=(value:string)=>value.length===11?`${value.slice(0,2)}-${value.slice(2,10)}-${value.slice(10)}`:value;
export const NO_CONNECTION='No pudimos conectarnos. Probá de nuevo en un rato.';
export const ARCA_DOWN='ARCA no responde en este momento. No es algo tuyo: probá de nuevo en unos minutos.';

export async function postJson(path:string,body:unknown) {
  const response=await fetch(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json().catch(()=>({})) as Record<string,unknown>;
  return {ok:response.ok,data};
}
// El motivo de una respuesta con error, en palabras.
export const problemText=(data:Record<string,unknown>,fallback:string)=>(data.problems as string[]|undefined)?.join(' ')||(data.error==='arca_unavailable'?ARCA_DOWN:fallback);
