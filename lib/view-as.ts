import { AREA_IDS, normalizePermissions, type Access, type Permissions } from './team-permissions';

// «Ver como»: los permisos que se están mirando viajan en una cookie corta ("nvenvnn|Depósito"), una letra por área.
export const VIEW_AS_COOKIE='rentia_view_as';
export const VIEW_AS_SECONDS=3600;
const LETTER:Record<Access,string>={none:'n',view:'v',edit:'e'};
const ACCESS:Record<string,Access>={n:'none',v:'view',e:'edit'};
export type ViewAs={permissions:Permissions;name:string};

export const writeViewAs=({permissions,name}:ViewAs)=>`${AREA_IDS.map(area=>LETTER[permissions[area]]).join('')}|${name.trim().slice(0,60)}`;
export function readViewAs(value:string|undefined|null):ViewAs|null {
  if(!value)return null;
  const match=/^([nve]+)\|([\s\S]*)$/.exec(value);
  if(!match||match[1].length!==AREA_IDS.length)return null;
  const permissions=normalizePermissions(Object.fromEntries(AREA_IDS.map((area,index)=>[area,ACCESS[match[1][index]]])));
  return permissions&&{permissions,name:match[2].slice(0,60)};
}
