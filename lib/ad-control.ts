// Pausar y volver a activar campañas de Meta desde Rentia. Cálculo puro: qué botón va en cada campaña,
// qué se pregunta antes de tocar nada y cómo se explica cada error. Rentia nunca cambia una campaña
// sola: siempre lo pide una persona y lo confirma.
export const META_CONTROL_SCOPE='ads_management';
export type AdAction='pause'|'resume';
// off: la tienda no tiene la función; needs-permission: falta el permiso de Meta; ready: se puede usar.
export type AdControlState='off'|'needs-permission'|'ready';
export type AdChange={id:number;at:string;actor:string;campaignId:string;name:string;action:AdAction};
// launch: lo mismo, para crear anuncios (pide más permisos).
export type AdControl={state:AdControlState;changes:AdChange[];launch:AdControlState};

export function adControlState(allowed:boolean,scopes:string|null|undefined):AdControlState {
  if(!allowed||!scopes)return 'off';
  return scopes.split(',').map(scope=>scope.trim()).includes(META_CONTROL_SCOPE)?'ready':'needs-permission';
}

// Lo que se puede hacer según el interruptor de la campaña en Meta (status, no effective_status: una campaña
// prendida puede no estar mostrando anuncios por otro motivo). Archivada o borrada: nada.
export function adActionFor(status:string|null|undefined):AdAction|null {
  const value=String(status||'').toUpperCase();
  return value==='ACTIVE'?'pause':value==='PAUSED'?'resume':null;
}

export type AdConfirmInput={action:AdAction;name:string;profit:number|null;dailyBudget:number|null;period:string;money:(value:number)=>string;isNew?:boolean};
export function adConfirmText({action,name,profit,dailyBudget,period,money,isNew}:AdConfirmInput) {
  const result=profit===null?'':profit<0?`En este período (${period}) perdió ${money(Math.abs(profit))} estimados.`:`Ojo: en este período (${period}) dejó ${money(profit)} de ganancia estimada.`;
  if(action==='pause')return {title:'¿Pausar esta campaña?',message:[`“${name}”`,result,'Todos sus anuncios dejan de mostrarse y de gastar. La podés volver a activar cuando quieras.'].filter(Boolean).join('\n\n'),confirmLabel:'Pausar en Meta'};
  if(isNew&&dailyBudget)return {title:'¿Activar esta campaña?',message:[`“${name}”`,`Empieza a mostrar tus anuncios y a gastar hasta ${money(dailyBudget)} por día, en promedio.`,'La podés pausar cuando quieras.'].join('\n\n'),confirmLabel:'Activar en Meta'};
  const budget=dailyBudget?`Vuelve a mostrar anuncios y a gastar hasta ${money(dailyBudget)} por día, en promedio.`:'Vuelve a mostrar anuncios y a gastar con el presupuesto que tiene en Meta.';
  return {title:'¿Volver a activar esta campaña?',message:[`“${name}”`,profit!==null&&profit<0?result:'',budget].filter(Boolean).join('\n\n'),confirmLabel:'Activar en Meta'};
}

// Lo que contestó Meta al rechazar un cambio: su explicación (si la mandó) y el código, para poder ayudar.
export type AdRefusal={message:string;code:string};

const ERRORS:Record<string,string>={
  meta_permission:'Meta no nos dejó cambiar esta campaña y quedó como estaba. Puede ser por tu rol en la cuenta publicitaria o porque Meta tiene frenada la cuenta.',
  meta_reconnect:'La conexión con Meta venció. Volvé a dar el permiso y probá de nuevo.',
  meta_busy:'Meta está recibiendo muchos pedidos. Esperá unos minutos y probá de nuevo.',
  campaign_closed:'Esta campaña está archivada o eliminada en Meta: ya no se puede prender ni apagar.',
  unknown_campaign:'No encontramos esta campaña en tu cuenta publicitaria. Actualizá Meta y probá de nuevo.',
  not_confirmed:'Le pedimos el cambio a Meta, pero todavía no lo confirmó. Fijate en el Administrador de anuncios antes de volver a intentar.',
};
export const adControlError=(code:string|undefined)=>ERRORS[code||'']||'No se pudo cambiar la campaña en Meta. No tocamos nada más: probá de nuevo en un rato.';

// Código de error de la API de Meta → motivo para la persona.
export function metaErrorReason(code:number):string {
  if(code===190||code===102)return 'meta_reconnect';
  if(code===10||code===294||(code>=200&&code<=299))return 'meta_permission';
  if([4,17,32,613].includes(code)||(code>=80000&&code<=80014))return 'meta_busy';
  return 'meta_error';
}
