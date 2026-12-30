import { validCuitDigits } from './business-profile';

// Lo que se ve de los cobros del plan: en qué quedó cada uno, cuándo es el próximo y con qué datos va la factura.
export type InvoiceKind='factura'|'nota_credito';
export const INVOICE_NAMES:Record<InvoiceKind,string>={factura:'Factura',nota_credito:'Nota de crédito'};
export type PlanPayment={id:string;amount:number;currency:string;status:string;paidAt:string;refunded:number;refunding:number;invoices:InvoiceKind[]};
export type PaymentState='paid'|'refunded'|'partial'|'refunding'|'rejected'|'disputed'|'pending';

export function paymentState(payment:Pick<PlanPayment,'status'|'amount'|'refunded'|'refunding'>):PaymentState {
  // Medio peso de diferencia por redondeo no lo hace parcial.
  if(payment.status==='refunded'||payment.refunded>0&&payment.refunded>=payment.amount-.5)return 'refunded';
  if(payment.refunding>0)return 'refunding';
  if(payment.refunded>0)return 'partial';
  if(['approved','processed'].includes(payment.status))return 'paid';
  if(['rejected','cancelled','canceled'].includes(payment.status))return 'rejected';
  if(payment.status==='charged_back')return 'disputed';
  return 'pending';
}

// Días que se mantiene el plan si un cobro falla (GRACE_DAYS en lib/mercadopago).
export const GRACE_TEXT_DAYS=7;

type Charged={status:string;providerStatus?:string|null;cancelAtPeriodEnd?:boolean;complimentary?:boolean;currentPeriodEnd?:string|null;providerAmount?:number|null;billingCycle:string;scheduledPlanId?:string|null;scheduledAmount?:number|null;scheduledBillingCycle?:string|null};
// El próximo cobro: el del plan actual o, si hay un cambio agendado, el primero del plan nuevo. null: no se va a cobrar nada.
export function nextCharge(subscription:Charged):{date:string;amount:number|null;annual:boolean}|null {
  if(subscription.complimentary||subscription.status!=='active'||!subscription.currentPeriodEnd)return null;
  if(subscription.scheduledPlanId)return {date:subscription.currentPeriodEnd,amount:subscription.scheduledAmount??null,annual:subscription.scheduledBillingCycle==='annual'};
  if(subscription.cancelAtPeriodEnd||subscription.providerStatus!=='authorized')return null;
  return {date:subscription.currentPeriodEnd,amount:subscription.providerAmount??null,annual:subscription.billingCycle==='annual'};
}

export type BillingProfile={name:string;cuit:string;condition:string;address:string};
export const BILLING_CONDITIONS=[['responsable_inscripto','Responsable inscripto'],['monotributo','Monotributo'],['exento','Exento'],['consumidor_final','Consumidor final']] as const;
export type ProfileProblem='name'|'cuit'|'condition';
export function parseBillingProfile(input:Record<string,unknown>):{profile:BillingProfile;problem:ProfileProblem|null} {
  const text=(value:unknown,max:number)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
  const profile={name:text(input.name,120),cuit:text(input.cuit,40).replace(/\D/g,''),condition:text(input.condition,40),address:text(input.address,160)};
  const problem=profile.name.length<2?'name' as const:!validCuitDigits(profile.cuit)?'cuit' as const:!BILLING_CONDITIONS.some(([id])=>id===profile.condition)?'condition' as const:null;
  return {profile,problem};
}

// Qué cambia al pasar de un plan a otro. null: queda igual (o no se sabe).
type Sized={orders:number|null;users:number|null;historyMonths:number|null};
const below=(value:number|null,other:number|null)=>value!==null&&(other===null||value<other);
export function planLosses(from:Sized,to:Sized,use:{people:number|null;usualSales:number|null}) {
  return {
    // Hoy hay más personas (o más ventas por mes) de las que entran en el plan nuevo.
    people:to.users!==null&&use.people!==null&&use.people>to.users?{now:use.people,fit:to.users}:null,
    sales:to.orders!==null&&use.usualSales!==null&&use.usualSales>to.orders?{usual:use.usualSales,fit:to.orders}:null,
    history:below(to.historyMonths,from.historyMonths)?to.historyMonths:null,
  };
}
