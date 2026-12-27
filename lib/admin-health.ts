// Qué conexión de una tienda necesita atención, para el estado de la administración.
export type ConnectionRow={user_id:string;provider:string;connection:string;sync:string|null;last_error:string|null;webhook_error:string|null;last_completed_at:string|null;connected_at:string;store_name:string|null;email:string;is_test:boolean|number|null};
export type ConnectionIssue={level:'red'|'amber';kind:'reconnect'|'failed'|'webhook'|'stale';since:string|null;error:string|null};

// Las que la tarea diaria actualiza sola. La publicidad se lee cuando la tienda abre el panel: que esté
// vieja no es una falla.
const DAILY=['tiendanube','shopify','mercadolibre'];
const HOUR=3600000;

export function connectionIssue(row:ConnectionRow,now=Date.now()):ConnectionIssue|null {
  const since=row.last_completed_at;
  const error=row.last_error||row.webhook_error||null;
  if(!['connected','authorized'].includes(row.connection))return {level:'red',kind:'reconnect',since,error:null};
  const age=now-Date.parse(since||row.connected_at);
  // Una falla suelta suele arreglarse sola: es grave cuando ya pasó un día sin una lectura buena.
  if(row.sync==='error')return {level:age>24*HOUR?'red':'amber',kind:'failed',since,error};
  if(DAILY.includes(row.provider)&&age>48*HOUR)return {level:'amber',kind:'stale',since,error};
  if(row.webhook_error)return {level:'amber',kind:'webhook',since,error:row.webhook_error};
  return null;
}
