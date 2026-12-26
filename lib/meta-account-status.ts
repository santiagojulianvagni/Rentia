// Estado de la cuenta publicitaria que informa Meta (account_status). Una cuenta frenada sigue
// diciendo que sus anuncios están activos: sin esto, el panel no se entera de que no se muestran.
export type MetaAccountState={external_account_id:string;name:string;account_status:number};
export type MetaAccountProblem={id:string;kind:'danger'|'warning';title:string;detail:string;stopped:boolean;url:string};

const DISABLED=2,UNSETTLED=3,RISK_REVIEW=7,PENDING_SETTLEMENT=8,GRACE_PERIOD=9,PENDING_CLOSURE=100,CLOSED=101;

// null si la cuenta está activa o si Meta manda un estado que no conocemos: no se inventa un problema.
export function metaAccountProblem(account:MetaAccountState|null|undefined):MetaAccountProblem|null {
  if(!account)return null;
  const status=Number(account.account_status),name=account.name||account.external_account_id;
  const url=`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${account.external_account_id.replace(/\D/g,'')}`;
  const problem=(kind:MetaAccountProblem['kind'],stopped:boolean,title:string,detail:string)=>({id:`meta-account-${status}`,kind,stopped,title,detail,url});
  if(status===UNSETTLED)return problem('danger',true,'Meta frenó tus anuncios por un pago pendiente',`Los anuncios de la cuenta ${name} no se muestran hasta que regularices el pago en Meta. Si ya pagaste, este aviso se va solo cuando Meta lo confirme.`);
  if(status===DISABLED)return problem('danger',true,'Meta inhabilitó tu cuenta publicitaria',`Los anuncios de la cuenta ${name} no se muestran. Entrá a Meta para ver el motivo y pedir una revisión.`);
  if(status===PENDING_SETTLEMENT||status===GRACE_PERIOD)return problem('warning',false,'Tenés un pago pendiente en Meta',`Si no se acredita, Meta puede frenar los anuncios de la cuenta ${name}. Revisá la facturación en Meta.`);
  if(status===RISK_REVIEW)return problem('warning',false,'Meta está revisando tu cuenta publicitaria',`Mientras dure la revisión, los anuncios de la cuenta ${name} pueden no mostrarse.`);
  if(status===PENDING_CLOSURE||status===CLOSED)return problem('warning',true,'Tu cuenta publicitaria de Meta está cerrada',`Los anuncios de la cuenta ${name} no se muestran. Si ahora usás otra cuenta, elegila en Publicidad → Meta Ads.`);
  return null;
}
