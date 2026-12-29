import {canManageRentia,getRentiaUser} from '../../lib/session';
import {allowsRequest,areaForApiPath,seesProfit} from '../../lib/team-permissions';
import {veilProfit} from '../../lib/profit-veil';
import {permissionsFor} from '../team-permissions';
import {publicOrigin} from '../../lib/public-origin';
import {recordError} from '../../db/database';
import {createRoute,HttpError} from './handler';

export {HttpError,assertOrigin,validate} from './handler';

// Los errores inesperados quedan en los registros de Vercel (buscar "rentia-error") y en la tabla error_reports.
function logError(entry:Record<string,unknown>) {
  console.error(JSON.stringify({tag:'rentia-error',...entry}));
  const detail=[`${entry.method} ${entry.path}`,entry.stack].filter(Boolean).join('\n');
  void recordError({source:'server',path:String(entry.path||''),message:String(entry.message||'Error'),detail}).catch(()=>undefined);
}

// Permisos por área: leer pide ver el área; cambiar (o una ruta de gestión) pide editarla. Las rutas
// sin área (cuenta, errores…) siguen con el rol: gestión = propietario o administrador.
async function permits(user:Awaited<ReturnType<typeof getRentiaUser>>&{},pathname:string,method:string,manager:boolean) {
  const area=areaForApiPath(pathname);
  // «Ver como»: se mira todo lo que ve esa persona, pero no se cambia nada.
  if(user.viewAs&&pathname!=='/api/account/view-as'&&!['GET','HEAD'].includes(method)) throw new HttpError(403,'view_as_read_only');
  if(!area) return !manager||canManageRentia(user);
  const permissions=await permissionsFor(user);
  return allowsRequest(permissions,pathname,method)&&(!manager||permissions[area]==='edit');
}
// Sin permiso de Finanzas, la respuesta sale sin la ganancia, los márgenes ni los costos.
async function veil(user:Awaited<ReturnType<typeof getRentiaUser>>&{},pathname:string) {
  if(!areaForApiPath(pathname)) return null;
  const permissions=await permissionsFor(user);
  return seesProfit(permissions)?null:(payload:unknown)=>veilProfit(pathname,payload,permissions.publicidad==='none');
}
export const route=createRoute({getUser:getRentiaUser,canManage:canManageRentia,permits,veil,configuredOrigin:publicOrigin,log:logError});
