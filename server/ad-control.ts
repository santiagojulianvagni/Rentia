import { getIntegrationCredentials } from '../db/database';
import { getControllableCampaign, listAdChanges, logAdChange, saveCampaignStatus } from '../db/ad-changes';
import { adControlState, metaErrorReason, type AdAction, type AdControl, type AdRefusal } from '../lib/ad-control';
import { adLaunchState } from '../lib/ad-launch';
import { isRentiaOwnerEmail } from '../lib/billing-checkout';
import { readMetaCampaign, setMetaCampaignStatus, MetaApiError } from '../lib/meta';
import type { RentiaUser } from '../lib/session';

// Prender y apagar campañas de Meta. Hasta que Meta apruebe el permiso ads_management para cualquier
// cuenta, solo lo ven los dueños de Rentia en su propia tienda. Con RENTIA_ADS_CONTROL_PUBLIC=1 se abre
// a todas (antes hay que cambiar la política de privacidad y las páginas que dicen que Rentia solo lee).
export type AdControlUser=Pick<RentiaUser,'id'|'email'|'role'|'name'>;
export const adControlAllowed=(user:AdControlUser,env:Record<string,string|undefined>=process.env)=>env.RENTIA_ADS_CONTROL_PUBLIC==='1'||(user.role==='owner'&&isRentiaOwnerEmail(user.email));

export async function getAdControl(user:AdControlUser):Promise<AdControl> {
  if(!adControlAllowed(user))return {state:'off',changes:[],launch:'off'};
  const integration=await getIntegrationCredentials(user.id,'meta');
  const state=adControlState(true,integration?.scopes);
  return {state,changes:state==='off'?[]:await listAdChanges(user.id),launch:adLaunchState(true,integration?.scopes)};
}

export class AdControlError extends Error {
  detail:AdRefusal|undefined;
  constructor(code:string,detail?:AdRefusal) { super(code);this.detail=detail; }
}
// Lo que contestó Meta queda en los registros y también se le muestra a la persona. Nunca incluye el token.
export function metaRefusal(error:unknown,step:string,route='ads/control') {
  if(!(error instanceof MetaApiError)){
    console.error(JSON.stringify({level:'error',route,step,message:error instanceof Error?error.message.slice(0,300):'unknown'}));
    return new AdControlError('meta_error');
  }
  console.error(JSON.stringify({level:'error',route,step,code:error.code,subcode:error.subcode,message:error.message.slice(0,300),userMessage:error.userMessage.slice(0,300)}));
  return new AdControlError(metaErrorReason(error.code),{message:error.userMessage.slice(0,400),code:[error.code,error.subcode].filter(Boolean).join('-')});
}

export async function changeCampaign(user:AdControlUser,campaignId:string,action:AdAction) {
  const integration=await getIntegrationCredentials(user.id,'meta');
  if(adControlState(adControlAllowed(user),integration?.scopes)!=='ready')throw new AdControlError('meta_permission');
  const campaign=await getControllableCampaign(user.id,campaignId);
  if(!campaign)throw new AdControlError('unknown_campaign');
  const target=action==='pause'?'PAUSED':'ACTIVE';
  const before=await readMetaCampaign(user.id,campaignId).catch(error=>{throw metaRefusal(error,'read');});
  // La campaña tiene que ser de esa misma cuenta publicitaria también según Meta.
  if(before.accountId!==campaign.external_account_id)throw new AdControlError('unknown_campaign');
  if(!['ACTIVE','PAUSED'].includes(before.status))throw new AdControlError('campaign_closed');
  let after=before;
  if(before.status!==target){
    await setMetaCampaignStatus(user.id,campaignId,target).catch(error=>{throw metaRefusal(error,'change');});
    // No alcanza con que Meta diga "ok": se vuelve a leer para mostrar lo que de verdad quedó.
    after=await readMetaCampaign(user.id,campaignId).catch(()=>{throw new AdControlError('not_confirmed');});
    if(after.status!==target)throw new AdControlError('not_confirmed');
    await logAdChange({userId:user.id,actor:user.name||'Rentia',accountId:campaign.external_account_id,campaignId,name:after.name||campaign.name,action,before:before.status,after:after.status});
  }
  // Recién cambiada, Meta puede informar "en proceso": se muestra el estado que se pidió.
  const effective=after.effectiveStatus==='IN_PROCESS'||!after.effectiveStatus?after.status:after.effectiveStatus;
  await saveCampaignStatus(user.id,campaign.external_account_id,campaignId,after.status,effective);
  return {status:after.status,effectiveStatus:effective,changed:before.status!==target};
}
