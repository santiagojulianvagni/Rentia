import {meliList,meliRecord} from './mercadolibre-data';
import type {BillingGroup} from './meli-billing-data';

// La factura de cada período, como la informa Mercado Libre: cuánto es, qué días abarca, cuándo vence y qué incluye.
// Los importes se guardan en centavos.
export type InvoicePeriod={group:BillingGroup;period:string;from:string;to:string;expiresAt:string|null;status:'open'|'closed';amount:number;unpaid:number};
export type InvoiceLine={name:string;amount:number;direction:'charge'|'credit'};
export type Perception={kind:'iva'|'iibb'|'other';name:string;amount:number;base:number|null;rate:number|null;date:string|null;document:string|null};
export type InvoiceDetail={lines:InvoiceLine[];perceptionsTotal:number;fromSales:number;paid:number;creditNotes:number;perceptions:Perception[]};
export type Invoice=InvoicePeriod&{detail:InvoiceDetail|null};

const INVALID='mercadolibre_invalid_billing_response';
export function invoiceCents(value:unknown):number {
  const amount=value===null||value===undefined||value===''?0:Number(value),cents=Math.round((amount+Number.EPSILON)*100);
  if(!Number.isSafeInteger(cents))throw new Error(INVALID);
  return cents;
}
const day=(value:unknown)=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}/.test(value)?value.slice(0,10):null;
/** Una factura abierta viene con vencimiento «9999-12-31»: todavía no tiene. */
export const dueDay=(value:unknown)=>{const date=day(value);return date&&date<'9000'?date:null;};
const text=(value:unknown,max=200)=>value===null||value===undefined||!String(value).trim()?null:String(value).trim().slice(0,max);
const plain=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function complete(value:unknown) {
  const row=meliRecord(value);
  if(Array.isArray(row.errors)&&row.errors.length)throw new Error('mercadolibre_partial_report');
  return row;
}

export function readInvoicePeriods(value:unknown,group:BillingGroup):InvoicePeriod[] {
  const row=complete(value);
  if(!Array.isArray(row.results))throw new Error(INVALID);
  return row.results.map(item=>{
    const data=meliRecord(item),dates=meliRecord(data.period),period=day(data.key),from=day(dates.date_from),to=day(dates.date_to);
    if(!period||!from||!to)throw new Error(INVALID);
    return {group,period,from,to,expiresAt:dueDay(data.debt_expiration_date)||dueDay(data.expiration_date),status:String(data.period_status).toUpperCase()==='OPEN'?'open' as const:'closed' as const,amount:invoiceCents(data.amount),unpaid:Math.max(0,invoiceCents(data.unpaid_amount))};
  });
}

export function readPerceptions(value:unknown):Perception[] {
  return meliList(complete(value).summary).map(item=>{
    const row=meliRecord(item),name=text(row.regimen_tax_type_description)||text(row.tax_type_description)||text(row.tax_type)||'Percepción';
    const words=plain([row.tax_type,row.tax_type_description,row.regimen_tax_type,row.regimen_tax_type_description].map(part=>text(part)||'').join(' '));
    const rate=Number(row.aliquot);
    return {kind:/\biva\b|valor agregado/.test(words)?'iva' as const:/iibb|ingresos brutos|\bib\b|sirtac/.test(words)?'iibb' as const:'other' as const,name,amount:invoiceCents(row.amount),
      base:row.taxable_amount===null||row.taxable_amount===undefined?null:invoiceCents(row.taxable_amount),rate:row.aliquot===null||row.aliquot===undefined||!Number.isFinite(rate)?null:rate,date:day(row.bill_date),document:text(row.legal_document_number)};
  });
}

export function readInvoiceSummary(value:unknown,perceptions:Perception[]):InvoiceDetail {
  const row=complete(value),bill=meliRecord(row.bill_includes),paid=meliRecord(row.payment_collected);
  const lines=(items:unknown,direction:InvoiceLine['direction'])=>meliList(items).map(item=>{const line=meliRecord(item);return {name:text(line.label)||'Otro cargo',amount:Math.abs(invoiceCents(line.amount)),direction};});
  return {lines:[...lines(bill.charges,'charge'),...lines(bill.bonuses,'credit')],perceptionsTotal:invoiceCents(bill.total_perceptions),
    fromSales:Math.abs(invoiceCents(paid.operation_discount)),paid:Math.abs(invoiceCents(paid.total_payment)),creditNotes:Math.abs(invoiceCents(paid.total_credit_note)),perceptions};
}

export type InvoiceState={kind:'open'|'paid'|'due'|'late';tone:'b'|'g'|'a'|'r';chip:string};
export function invoiceState(invoice:Pick<Invoice,'status'|'unpaid'|'expiresAt'>,today:string):InvoiceState {
  if(invoice.status==='open')return {kind:'open',tone:'b',chip:'Todavía abierta'};
  if(invoice.unpaid<=0)return {kind:'paid',tone:'g',chip:'Pagada'};
  return invoice.expiresAt&&invoice.expiresAt<today?{kind:'late',tone:'r',chip:'Vencida'}:{kind:'due',tone:'a',chip:'Falta pagar'};
}

/** Las que hay que volver a leer: las abiertas, las nuevas, las que cambiaron y las que cerraron hace poco (pueden llegar devoluciones). */
export function invoicesToRead(listed:InvoicePeriod[],saved:Array<Pick<Invoice,'group'|'period'|'amount'|'unpaid'|'status'>&{detailAt:string|null}>,now:number) {
  const known=new Map(saved.map(row=>[`${row.group}:${row.period}`,row])),recent=new Date(now-45*86400000).toISOString().slice(0,10);
  return listed.filter(row=>{
    const before=known.get(`${row.group}:${row.period}`);
    return row.status==='open'||!before?.detailAt||before.status!==row.status||before.amount!==row.amount||before.unpaid!==row.unpaid||row.to>=recent&&row.amount>0;
  }).sort((a,b)=>b.period.localeCompare(a.period)||a.group.localeCompare(b.group));
}

/** La que se muestra al entrar: la última con cargos; si recién abrió una vacía, la anterior. */
export function defaultInvoice(invoices:Invoice[]) {
  const sorted=[...invoices].sort((a,b)=>b.to.localeCompare(a.to)||a.group.localeCompare(b.group));
  return sorted.find(row=>row.status==='closed'&&row.unpaid>0)||sorted.find(row=>row.amount>0)||sorted[0]||null;
}
