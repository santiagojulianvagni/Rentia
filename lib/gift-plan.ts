import { clearScheduledPlanChange } from '../db/billing';
import { clearPendingPlanChange, getOrCreateSubscription, grantComplimentaryPlan, recordError } from '../db/database';
import { cancelProviderSubscription } from './payments';

// Dar un plan sin cargo. Antes se cancela lo que se le estaba cobrando: el débito vigente y el de una bajada
// de plan agendada. Si alguno no se puede cancelar, no se da el plan (se le seguiría cobrando). Un pago que
// quedó a medio aprobar se cancela también, pero si falla solo se anota. Lo ya cobrado no se devuelve.
export async function giftPlan(userId:string,planId:string) {
  const subscription=await getOrCreateSubscription(userId);
  if(!subscription)throw new Error('account_not_found');
  let canceled=false;
  if(['mercadopago','shopify'].includes(subscription.provider||'')) {
    const cancel=(id:string,status:string|null)=>cancelProviderSubscription({user_id:userId,provider:subscription.provider,provider_subscription_id:id,provider_status:status});
    const live=[
      ...(subscription.provider_subscription_id&&['authorized','paused'].includes(subscription.provider_status||'')?[subscription.provider_subscription_id]:[]),
      ...(subscription.scheduled_subscription_id?[subscription.scheduled_subscription_id]:[]),
    ];
    for(const id of live) {
      try{await cancel(id,'authorized');canceled=true;}
      catch(error){
        await recordError({source:'server',path:'gift plan',message:`No se pudo cancelar ${id}: ${error instanceof Error?error.message:String(error)}`}).catch(()=>undefined);
        throw new Error('provider_cancel_failed',{cause:error});
      }
    }
    const unfinished=[subscription.pending_subscription_id,subscription.provider_status==='pending'?subscription.provider_subscription_id:null].filter((id):id is string=>Boolean(id));
    for(const id of unfinished) await cancel(id,'pending').catch(error=>recordError({source:'server',path:'gift plan',message:`Pago sin terminar ${id}: ${error instanceof Error?error.message:String(error)}`}).catch(()=>undefined));
  }
  await clearScheduledPlanChange(userId);
  await clearPendingPlanChange(userId);
  return {subscription:await grantComplimentaryPlan(userId,planId),canceled};
}
