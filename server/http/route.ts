import {canManageRentia,getRentiaUser} from '../../lib/session';
import {allowsRequest,areaForApiPath} from '../../lib/team-permissions';
import {permissionsFor} from '../team-permissions';
import {publicOrigin} from '../../lib/public-origin';
import {recordError} from '../../db/database';
import {createRoute} from './handler';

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
  if(!area) return !manager||canManageRentia(user);
  const permissions=await permissionsFor(user);
  return manager?permissions[area]==='edit':allowsRequest(permissions,pathname,method);
}
export const route=createRoute({getUser:getRentiaUser,canManage:canManageRentia,permits,configuredOrigin:publicOrigin,log:logError});
