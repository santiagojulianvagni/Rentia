import { argentinaMonth } from './local-date';
import { planUsd } from './mercadopago';
import { getPlan } from './plans';
import { isTestAccount } from './test-accounts';

// Resumen del negocio para la administración. Solo cuenta clientes: las cuentas de prueba quedan afuera.
type Flag=boolean|number|null;
export type SummaryStore={user_id:string;email:string;store_name:string|null;created_at:string;is_test:Flag;plan_id:string|null;status:string|null;billing_cycle:string|null;provider:string|null;provider_status:string|null;trial_ends_at:string|null;current_period_end:string|null;cancel_at_period_end:Flag;canceled_at:string|null;scheduled_subscription_id:string|null;test_charge_sandbox:Flag};
export type SummaryPayment={id:string;user_id:string;amount:number;currency:string;status:string;paid_at:string;email:string;store_name:string|null;is_test:Flag;refunded:number;
  // Las facturas que ya se le subieron a ese cobro y con qué datos van (null: la tienda todavía no los cargó).
  invoices?:string|null;bill_name?:string|null;bill_cuit?:string|null;bill_condition?:string|null;bill_address?:string|null};
export type SummaryRefund={amount:number;currency:string;resolved_at:string;email:string|null;is_test:Flag};

const DAY=86400000;
const PAID=['mercadopago','shopify'];
export const TRIAL_SOON_DAYS=7;
export const SUMMARY_MONTHS=6;

// Los últimos meses (AAAA-MM), del actual hacia atrás.
export function recentMonths(now:Date,count=SUMMARY_MONTHS) {
  const [year,month]=argentinaMonth(now.toISOString()).split('-').map(Number);
  return Array.from({length:count},(_,index)=>new Date(Date.UTC(year,month-1-index,1)).toISOString().slice(0,7));
}

// Suscripción que se va a renovar: activa, sin baja pedida, con el débito vigente (o una bajada de plan
// ya autorizada). Un cobro de prueba de Shopify no es un ingreso.
export function renews(store:SummaryStore) {
  return store.status==='active'&&!store.cancel_at_period_end&&PAID.includes(store.provider||'')&&(store.provider_status==='authorized'||Boolean(store.scheduled_subscription_id))&&!store.test_charge_sandbox;
}

// Precio del plan por mes, en dólares. El anual se reparte en 12.
export function monthlyUsd(store:Pick<SummaryStore,'plan_id'|'billing_cycle'>) {
  const annual=store.billing_cycle==='annual';
  return (planUsd(getPlan(store.plan_id),annual?'annual':'monthly')||0)/(annual?12:1);
}

export function businessSummary(input:{stores:SummaryStore[];payments:SummaryPayment[];refunds:SummaryRefund[];rate:number|null;now?:Date}) {
  const now=input.now||new Date();
  const stores=input.stores.filter(store=>!isTestAccount(store));
  const paying=stores.filter(renews);
  const incomeUsd=Math.round(paying.reduce((sum,store)=>sum+monthlyUsd(store),0)*100)/100;
  // Un cobro devuelto igual entró: se suma como cobrado y se resta como devuelto.
  const payments=input.payments.filter(item=>item.currency==='ARS'&&['approved','refunded'].includes(item.status)&&!isTestAccount(item));
  const refunds=[
    ...input.refunds.filter(item=>item.currency==='ARS'&&!(item.email&&isTestAccount({email:item.email,is_test:item.is_test}))).map(item=>({at:item.resolved_at,amount:item.amount})),
    // Devuelto directo en Mercado Pago, sin pasar por la administración.
    ...payments.filter(item=>item.status==='refunded'&&!(item.refunded>0)).map(item=>({at:item.paid_at,amount:item.amount})),
  ];
  const months=recentMonths(now).map(month=>{
    const inMonth=(iso:string|null)=>Boolean(iso)&&argentinaMonth(iso!)===month;
    return {
      month,
      signups:stores.filter(store=>inMonth(store.created_at)).length,
      // Solo bajas de un plan que se llegó a pagar.
      cancellations:stores.filter(store=>inMonth(store.canceled_at)&&PAID.includes(store.provider||'')&&store.current_period_end!==null).length,
      collected:payments.filter(item=>inMonth(item.paid_at)).reduce((sum,item)=>sum+item.amount,0),
      refunded:refunds.filter(item=>inMonth(item.at)).reduce((sum,item)=>sum+item.amount,0),
    };
  });
  const trialsEnding=stores.filter(store=>store.status==='trialing'&&store.trial_ends_at!==null&&Date.parse(store.trial_ends_at)>now.getTime()&&Date.parse(store.trial_ends_at)<=now.getTime()+TRIAL_SOON_DAYS*DAY)
    .sort((a,b)=>a.trial_ends_at!.localeCompare(b.trial_ends_at!)).map(store=>({user_id:store.user_id,store_name:store.store_name,email:store.email,trial_ends_at:store.trial_ends_at!}));
  const rejected=stores.filter(store=>store.status==='past_due').map(store=>({user_id:store.user_id,store_name:store.store_name,email:store.email,provider:store.provider}));
  return {incomeUsd,incomeArs:input.rate?Math.round(incomeUsd*input.rate):null,paying:paying.length,months,trialsEnding,rejected};
}
export type BusinessSummary=ReturnType<typeof businessSummary>;
