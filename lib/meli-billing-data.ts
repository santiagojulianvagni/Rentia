import {meliId,meliList,meliRecord} from './mercadolibre-data';

export type BillingGroup='ML'|'MP';
export type BillingEntry={
  id:string;name:string;code:string;type:string;direction:'charge'|'credit'|'unknown';amountCents:number;
  currency:string;createdAt:string|null;orderIds:string[];shippingId?:string|null;buyerShippingCents?:number|null;operationIds:string[];documentId:string|null;
  documentNumber:string|null;documentType:string;documentStatus:string|null;status:string|null;
  debited:string|null;originalChargeId:string|null;discountCents:number|null;discountReason:string|null;
};
export type BillingCategory='sales'|'financing'|'shipping'|'logistics'|'advertising'|'payments'|'taxes'|'other';
// Presentation only: never use this heuristic to debit profit or classify a
// withholding as an expense. Unknown/new provider codes remain visible.
export function billingCategory(name:string):BillingCategory {
  const text=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if(/impuesto|percepcion|retencion|tribut|tax/.test(text))return 'taxes';
  if(/financia|cuotas/.test(text))return 'financing';
  if(/envio|shipping|flex|flete/.test(text))return 'shipping';
  if(/fulfillment|almacen|storage|logistica|deposito|\bfull\b|stock/.test(text))return 'logistics';
  if(/publicidad|advertising|product ads/.test(text))return 'advertising';
  // Lo que cobra Mercado Pago por cada cobro de la tienda propia.
  if(/cobrar con mercado ?pago/.test(text))return 'payments';
  if(/venta|vender|vendid|comision|procesamiento/.test(text))return 'sales';
  return 'other';
}
function text(value:unknown,max=500):string|null {return typeof value==='string'&&value.trim()?value.trim().slice(0,max):null;}
function optionalId(value:unknown):string|null {return value===null||value===undefined?null:meliId(value);}
function cents(value:unknown):number {
  if(typeof value!=='number'||!Number.isFinite(value))throw new Error('mercadolibre_invalid_billing_response');
  const amount=Math.round((value+Number.EPSILON)*100);
  if(!Number.isSafeInteger(amount)||amount<0)throw new Error('mercadolibre_invalid_billing_response');
  return amount;
}
// El período abierto puede llevar el nombre del mes que viene: arranca a mitad de este.
export function billingPeriod(value:string) {
  if(!/^20\d{2}-(0[1-9]|1[0-2])-01$/.test(value))throw new Error('invalid_billing_period');
  const date=Date.parse(`${value}T00:00:00Z`),now=new Date();
  const first=Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-12,1),last=Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1);
  if(!Number.isFinite(date)||date<first||date>last)throw new Error('invalid_billing_period');
  return value;
}
export function billingJob(group:BillingGroup,period:string){return `mercadolibre_billing:${group}:${period}`;}
export function normalizeBillingEntry(value:unknown,documentType:string):BillingEntry {
  const row=meliRecord(value),charge=meliRecord(row.charge_info),discount=meliRecord(row.discount_info);
  const type=text(charge.detail_type,80)||'UNKNOWN';
  const normalized=type.toUpperCase();
  const sales=meliList(row.sales_info),operation=meliRecord(row.operation_info);
  const ids=(values:unknown[])=>Array.from(new Set(values.filter(v=>v!==null&&v!==undefined).map(v=>meliId(v))));
  const createdAt=text(charge.creation_date_time,80);
  const currency=text(meliRecord(row.currency_info).currency_id,12);
  if(!currency||!/^([A-Z]{3})$/.test(currency))throw new Error('mercadolibre_invalid_billing_response');
  return {
    id:meliId(charge.detail_id),name:text(charge.transaction_detail)||text(charge.detail_sub_type,80)||'Concepto sin descripción',
    code:text(charge.detail_sub_type,80)||'SIN_CODIGO',type,
    direction:normalized==='CHARGE'?'charge':normalized==='BONUS'?'credit':'unknown',
    amountCents:cents(charge.detail_amount),currency,
    createdAt:createdAt&&Number.isFinite(Date.parse(createdAt))?createdAt:null,
    orderIds:ids(sales.map(s=>meliRecord(s).order_id)),shippingId:text(meliRecord(row.shipping_info).shipping_id===null||meliRecord(row.shipping_info).shipping_id===undefined?null:String(meliRecord(row.shipping_info).shipping_id),40),
    // Flete a cargo del comprador: viene adentro del cargo por envío, pero no lo paga la tienda.
    buyerShippingCents:(value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.round(value*100):null)(meliRecord(row.shipping_info).receiver_shipping_cost),
    operationIds:ids([...sales.map(s=>meliRecord(s).operation_id),operation.reference_id]),
    documentId:optionalId(meliRecord(row.document_info).document_id),documentNumber:text(charge.legal_document_number,150),
    documentType,documentStatus:text(charge.legal_document_status_description)||text(charge.legal_document_status,80),
    status:text(charge.status_description)||text(charge.status,80),debited:text(charge.debited_from_operation_description)||text(charge.debited_from_operation,80),
    originalChargeId:optionalId(charge.charge_bonified_id),
    discountCents:discount.discount_amount===null||discount.discount_amount===undefined?null:cents(discount.discount_amount),discountReason:text(discount.discount_reason),
  };
}
export type BillingProgress={version:1;sellerId:string;generation:string;document:number;cursor:string;retryAt:number;error:string|null;startedAt:string;completedAt:string|null;previousAt?:string|null};
// previousAt: cuándo se completó la lectura anterior. Mientras se relee, sus cargos se siguen mostrando.
export function newBillingProgress(sellerId:string,previousAt:string|null=null):BillingProgress {
  return {version:1,previousAt,sellerId,generation:crypto.randomUUID(),document:0,cursor:'0',retryAt:0,error:null,startedAt:new Date().toISOString(),completedAt:null};
}
export function readBillingProgress(value:string|null,sellerId:string):BillingProgress|null {
  try {
    const data=JSON.parse(value||'null');
    if(data?.version!==1||data.sellerId!==sellerId||typeof data.generation!=='string'||!Number.isInteger(data.document)||data.document<0||data.document>2||!/^\d+$/.test(data.cursor)||!Number.isFinite(data.retryAt)||typeof data.startedAt!=='string')return null;
    return data;
  }catch{return null;}
}
// Volver a conectar pide el permiso de nuevo: una conexión anterior a esta fecha no incluye la facturación.
const BILLING_PERMISSION_FROM='2026-12-26T00:00:00.000Z';
const DENIED_PAUSE_MS=12*3600_000;
/** Cómo seguir cuando Mercado Libre no deja leer la factura: volver a conectar, o ya se hizo y sigue igual. */
export const billingPermission=(error:string|null,connectedAt:string):'reconnect'|'denied'|null=>error==='mercadolibre_reauthorize'?'reconnect':error!=='mercadolibre_permission_missing'?null:connectedAt<BILLING_PERMISSION_FROM?'reconnect':'denied';
/** ¿Sigue la pausa después de un error? Volver a conectar la corta, y pedirlo a mano también (con un minuto entre pedidos). */
export function billingPaused(state:{retryAt:number;error:string|null}|null,connectedAt:string,force:boolean,now=Date.now()) {
  if(!state?.retryAt||state.retryAt<=now)return false;
  if(state.error!=='mercadolibre_permission_missing')return true;
  const failedAt=state.retryAt-DENIED_PAUSE_MS;
  return !(Date.parse(connectedAt)>failedAt||force&&now-failedAt>60_000);
}
export const billingRetrySeconds=(code:string,seconds:number)=>code==='mercadolibre_permission_missing'||code==='mercadolibre_resource_unavailable'?DENIED_PAUSE_MS/1000:Math.max(30,seconds);
