import { PAYMENT_LABELS, type Currency, type ImportInput, type ImportPayment, type ImportRecord, type PaymentConcept } from '../../lib/imports';
import type { SaleCosts } from '../../lib/stock-exit';
import { argentinaDay } from '../../lib/local-date';
import { dayText } from './stock-text';

// Lo que comparten el formulario y las tarjetas de Importaciones. until: el costo que tenía hasta un día.
export type ImportProduct={variantId:number;name:string;sku:string|null;provider:string;price:number;cost:number;stock:number|null;image:string|null;until:{day:string;cost:number}|null};
// Cómo se vende cada producto hoy: precio, ritmo y lo que cuesta vender en su canal.
export type ImportSale={price:number|null;average:boolean;perDay:number;stock:number;costs:SaleCosts|undefined};
export type Money=(value:number)=>string;

export const today=()=>argentinaDay(new Date().toISOString());
// Montos en dólares: sin decimales si son redondos; el costo por unidad, siempre con dos.
export const usd=(value:number)=>`US$ ${value.toLocaleString('es-AR',{minimumFractionDigits:Number.isInteger(Math.round(value*100)/100)?0:2,maximumFractionDigits:2})}`;
export const usdUnit=(value:number)=>`US$ ${value.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const short=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'UTC'}),shortYear=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
// El año solo si queda lejos: "16 ene" en diciembre se entiende.
export const shortDay=(date:string)=>(Math.abs(Date.parse(date)-Date.parse(today()))<300*86_400_000?short:shortYear).format(new Date(`${date}T12:00:00Z`)).replace('.','');
export const longDay=dayText;
export const amountText=(payment:Pick<ImportPayment,'amount'|'currency'>,money:Money)=>payment.currency==='USD'?usd(payment.amount):money(payment.amount);
export const isOverdue=(payment:Pick<ImportPayment,'paid'|'date'>)=>!payment.paid&&Boolean(payment.date)&&payment.date!<today();
// Los productos vinculados salen con su nombre de hoy; los nuevos, con el que escribió la tienda.
export const lineName=(line:{variantId:number|null;name:string},item:{name:string;lines:unknown[]},products:Map<number,ImportProduct>)=>(line.variantId!==null?products.get(line.variantId)?.name:'')||line.name||(item.lines.length===1?item.name:'Producto sin nombre');

export type PaymentDraft={concept:PaymentConcept;label:string;amount:string;currency:Currency;date:string;paid:boolean;paidOn:string;rate:string};
export type LineDraft={key:number;variantId:number|null;name:string;units:string;price:string;lost:number;sellPrice:string;perMonth:string};
export type ImportDraft=Omit<ImportInput,'lines'|'payments'|'arrivalDate'|'receivedOn'>&{arrivalDate:string;receivedOn:string;lines:LineDraft[];payments:PaymentDraft[]};
let nextKey=1;
const written=(value:number|null|undefined)=>value===null||value===undefined?'':value.toLocaleString('es-AR',{maximumFractionDigits:4});
export const newPayment=(concept:PaymentConcept,currency:Currency):PaymentDraft=>({concept,label:'',amount:'',currency,date:'',paid:false,paidOn:'',rate:''});
export const newLine=():LineDraft=>({key:nextKey++,variantId:null,name:'',units:'',price:'',lost:0,sellPrice:'',perMonth:''});
export const emptyDraft=(mono:boolean|null):ImportDraft=>({name:'',lines:[newLine()],split:'value',planned:false,arrivalDate:'',received:false,receivedOn:'',recoversIva:mono===null?null:!mono,
  payments:[newPayment('sena','USD'),newPayment('saldo','USD'),newPayment('flete','USD'),newPayment('impuestos','ARS'),newPayment('iva','ARS')]});
export const toDraft=(item:ImportRecord,mono:boolean|null):ImportDraft=>({name:item.name,split:item.split,planned:item.planned,arrivalDate:item.arrivalDate||'',received:item.received,receivedOn:item.receivedOn||'',recoversIva:item.recoversIva??(mono===null?null:!mono),
  lines:item.lines.map(line=>({key:nextKey++,variantId:line.variantId,name:line.name,units:written(line.units),price:written(line.price),lost:line.lost,sellPrice:written(line.sellPrice),perMonth:written(line.perMonth)})),
  payments:item.payments.map(payment=>({concept:payment.concept,label:payment.label||'',amount:written(payment.amount),currency:payment.currency,date:payment.date||'',paid:payment.paid,paidOn:payment.paidOn||'',rate:written(payment.rate)}))});
export const draftPaymentName=(payment:PaymentDraft)=>payment.label.trim()||PAYMENT_LABELS[payment.concept];

export const IMPORT_ERRORS:Record<string,string>={
  too_many_imports:'Llegaste al máximo de 200 importaciones: borrá alguna vieja.',unknown_product:'Ese producto ya no está en tu tienda. Elegí otro.',repeated_product:'Pusiste el mismo producto dos veces. Juntá las unidades en uno solo.',
  import_without_product:'Elegí a qué producto de tu tienda corresponde para usar su costo.',cost_unavailable:'Falta la cotización del dólar para calcular el costo. Revisala en Configuración.',cost_from_future:'Elegí una fecha que no sea futura.',
};
