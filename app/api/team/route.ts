import { clerkClient } from '@clerk/nextjs/server';
import { z } from 'zod';
import { expiredInvitations } from '../../../lib/team-history';
import { normalizeNotices, receivable } from '../../../lib/team-notices';
import { AREA_IDS, effectivePermissions, normalizePermissions, withinReach, type Permissions } from '../../../lib/team-permissions';
import { listHistory, recordHistory } from '../../../server/team-history';
import { memberIdentity } from '../../../server/team-member';
import { deleteNotices, inviteKey, listNotices, mailsOff, saveNotices } from '../../../server/team-notices';
import { deleteInvitePermissions, deletePermissions, forgetPermissionsCache, listPermissions, permissionsFor, savedInvitePermissions, savePermissions } from '../../../server/team-permissions';
import { HttpError, route } from '../../../server/http/route';
import { env } from '../../../lib/env';
import { rentiaInvitationUrl } from '../../../lib/invitation-url';
import { acquireTeamAdmission, releaseTeamAdmission, renewTeamAdmission, teamSnapshot } from '../../../lib/team-capacity';
import { getOrCreateSubscription } from '../../../db/database';
import { teamEntitlement } from '../../../lib/plans';
import { clerkMemberLimit, clerkMemberLimits, clerkRejectedLimit } from '../../../lib/clerk-limits';
import { hitRateLimits } from '../../../lib/rate-limit';

const TEAM_INVITES_PER_HOUR=5,TEAM_INVITES_PER_DAY=20;

function roleLabel(role:string,owner:boolean) {
  return owner?'Propietario':role==='org:admin'?'Administrador':'Miembro · consulta';
}
function failure(error:string,status=400):never{throw new HttpError(status,error);}
const Role=z.enum(['org:admin','org:member']);
const PermissionsInput=z.record(z.string(),z.enum(['none','view','edit']));
const NoticesInput=z.array(z.string().max(40)).max(40);
// replaces: la invitación pendiente que se vuelve a mandar. again: una que ya venció.
const InviteBody=z.object({email:z.string(),role:Role.optional(),permissions:PermissionsInput.optional(),notices:NoticesInput.optional(),replaces:z.string().max(200).optional(),again:z.boolean().optional()});
// Cambiar el acceso de una persona (userId) o de una invitación pendiente (email): por rol o por áreas.
const RoleBody=z.object({userId:z.string().optional(),email:z.string().optional(),role:Role.optional(),permissions:PermissionsInput.optional(),notices:NoticesInput.optional()});
// Con todas las áreas en "edita" es administrador en Clerk; si no, miembro (los permisos por área deciden).
const roleFor=(permissions:Permissions)=>AREA_IDS.every(area=>permissions[area]==='edit')?'org:admin' as const:'org:member' as const;
const RemoveBody=z.record(z.string(),z.unknown());
type Client=Awaited<ReturnType<typeof clerkClient>>;

const samePermissions=(first:Permissions,second:Permissions)=>AREA_IDS.every(area=>first[area]===second[area]);
// Quién hizo el cambio, para el historial. Si Clerk no responde, el cambio sigue igual.
const nameOf=(clerkUserId:string|null)=>clerkUserId?memberIdentity(clerkUserId).then(person=>person.name).catch(()=>null):Promise.resolve(null);
// El acceso que tiene hoy una persona: el elegido, el de su invitación si todavía no entró, o el de su rol.
async function memberAccess(client:Client,storeUserId:string,organizationId:string,userId:string) {
  const [list,saved]=await Promise.all([client.organizations.getOrganizationMembershipList({organizationId,userId:[userId],limit:1}),listPermissions(storeUserId)]);
  const membership=list.data[0];
  if(!membership) return null;
  const profile=membership.publicUserData,email=profile?.identifier||'';
  return {email,name:[profile?.firstName,profile?.lastName].filter(Boolean).join(' ')||email||'Usuario',permissions:effectivePermissions(membership.role==='org:admin'?'admin':'member',saved.byMember(userId)??saved.byEmail(email))};
}

// Última vez que usó Rentia cada persona (Clerk guarda la última actividad y el último ingreso). Solo se pide para quien gestiona el
// equipo; si Clerk falla, la pantalla sigue sin ese dato.
async function lastSignIns(client:Client,userIds:string[]) {
  const found=new Map<string,number>();
  try {
    for(let index=0;index<userIds.length;index+=100) {
      const page=await client.users.getUserList({userId:userIds.slice(index,index+100),limit:100});
      for(const item of page.data) { const last=Math.max(item.lastActiveAt||0,item.lastSignInAt||0);if(last>0) found.set(item.id,last); }
    }
  } catch { /* sin el dato: la fila muestra solo el correo */ }
  return found;
}

export const GET=route({},async({user})=>{
  try {
    if(!user.organizationId) {
      const entitlement=teamEntitlement(await getOrCreateSubscription(user.id));
      return {members:[{userId:'legacy-owner',name:user.name,email:user.email,role:'owner',roleLabel:'Propietario',owner:true,createdAt:null}],invitations:[],canManage:true,transition:true,currentRole:'owner',capacity:{...entitlement,used:1,active:1,pending:0,remaining:Math.max(0,(entitlement.limit||1)-1),overLimit:false}};
    }
    const client=await clerkClient();
    const {memberships,invitations,capacity}=await teamSnapshot(client,user);
    const [saved,notices,mine]=await Promise.all([listPermissions(user.id),listNotices(user.id),permissionsFor(user)]);
    const manages=mine.equipo==='edit';
    const [history,off,past]=manages?await Promise.all([listHistory(user.id),mailsOff(user.id),client.organizations.getOrganizationInvitationList({organizationId:user.organizationId,status:['expired'],limit:100}).then(page=>page.data).catch(()=>[])]):[[],[],[]];
    const members=memberships.map(item=>item.publicUserData?.identifier||''),pending=invitations.map(item=>item.emailAddress);
    const inviteAccess=(role:string,email:string)=>effectivePermissions(role==='org:admin'?'admin':'member',saved.byEmail(email));
    const signIns=manages?await lastSignIns(client,memberships.map(item=>item.publicUserData?.userId||'').filter(Boolean)):new Map<string,number>();
    return {
      members:memberships.map(membership=>{
        const profile=membership.publicUserData;
        const owner=profile?.userId===user.ownerClerkUserId;
        const lastSignInAt=signIns.get(profile?.userId||'');
        return {userId:profile?.userId||'',name:[profile?.firstName,profile?.lastName].filter(Boolean).join(' ')||profile?.identifier||'Usuario',email:profile?.identifier||'',imageUrl:profile?.imageUrl||'',role:owner?'owner':membership.role,roleLabel:roleLabel(membership.role,owner),owner,createdAt:membership.createdAt,...(lastSignInAt?{lastSignInAt}:{}),
          permissions:effectivePermissions(owner?'owner':membership.role==='org:admin'?'admin':'member',owner?null:saved.byMember(profile?.userId||'')??saved.byEmail(profile?.identifier||'')),notices:notices.get(profile?.userId||'')??notices.get(inviteKey(profile?.identifier||''))??[]};
      }),
      invitations:invitations.map(invitation=>({id:invitation.id,email:invitation.emailAddress,role:invitation.role,roleLabel:roleLabel(invitation.role,false),status:invitation.status,createdAt:invitation.createdAt,expiresAt:invitation.expiresAt,
        permissions:inviteAccess(invitation.role,invitation.emailAddress),notices:notices.get(inviteKey(invitation.emailAddress))??[]})),
      // Las que vencieron sin respuesta: se pueden volver a mandar con el mismo acceso.
      expired:expiredInvitations(past,{members,pending,history}).map(invitation=>({id:invitation.id,email:invitation.emailAddress,expiresAt:invitation.expiresAt,permissions:inviteAccess(invitation.role,invitation.emailAddress),notices:notices.get(inviteKey(invitation.emailAddress))??[]})),
      history,mailsOff:off,
      canManage:manages,permissions:mine,currentRole:user.role,currentUserId:user.clerkUserId,capacity,
    };
  } catch {return failure('team_unavailable',503);}
});

export const POST=route({access:'manager',body:InviteBody,invalidBody:'invalid_data'},async({user,body,request})=>{
  if(!user.organizationId||!user.clerkUserId) return failure('forbidden',403);
  const email=body.email.trim().toLowerCase();
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return failure('invalid_email');
  // Nadie da más de lo que tiene.
  const permissions=body.permissions?normalizePermissions(body.permissions):null;
  if(body.permissions&&!permissions) return failure('invalid_data');
  const role=permissions?roleFor(permissions):body.role??'org:member',given=permissions??effectivePermissions(role==='org:admin'?'admin':'member',null);
  if(!withinReach(await permissionsFor(user),given)) return failure('over_reach',403);
  let token:string|null=null;
  let invitationInFlight=false;
  try {
    token=await acquireTeamAdmission(user.id);
    if(!token) return failure('team_busy',409);
    const client=await clerkClient();
    const {memberships,invitations,capacity}=await teamSnapshot(client,user);
    const replaced=body.replaces?invitations.find(item=>item.id===body.replaces&&item.emailAddress.toLowerCase()===email):undefined;
    if(body.replaces&&!replaced) return failure('invitation_changed',409);
    if(memberships.some(item=>item.publicUserData?.identifier?.toLowerCase()===email)||invitations.some(item=>item!==replaced&&item.emailAddress.toLowerCase()===email)) return failure('already_invited',409);
    const saved=(await listPermissions(user.id)).byEmail(email);
    if(replaced&&!withinReach(await permissionsFor(user),effectivePermissions(replaced.role==='org:admin'?'admin':'member',saved))) return failure('above_you',403);
    const used=capacity.used-(replaced?1:0);
    if(capacity.limit===null) return failure('team_limit_unconfigured',409);
    if(used>=capacity.limit) throw new HttpError(409,'team_limit_reached',{capacity});
    if(!await renewTeamAdmission(user.id,token)) return failure('team_busy',409);
    // Clerk no acepta un límite mayor al de su plan: se pide el cupo del plan de Rentia (sin pasar el
    // tope de Clerk) y, si Clerk lo rechaza, el tope viejo. Si con eso no entra nadie más, se avisa.
    const organizationId=user.organizationId;
    const candidates=clerkMemberLimits(capacity.limit).filter(limit=>limit>used);
    if(!candidates.length) throw new HttpError(409,'team_provider_limit',{providerLimit:clerkMemberLimit(capacity.limit)});
    let accepted=false;
    for(const maxAllowedMemberships of candidates) {
      try { await client.organizations.updateOrganization(organizationId,{maxAllowedMemberships});accepted=true;break; }
      catch(error) { if(!clerkRejectedLimit(error))throw error; /* Clerk rechazó ese cupo: se prueba con el siguiente */ }
    }
    if(!accepted) throw new HttpError(409,'team_provider_limit',{providerLimit:candidates[candidates.length-1]});
    const config=env as unknown as {RENTIA_PUBLIC_ORIGIN?:string};
    const redirectUrl=rentiaInvitationUrl(config.RENTIA_PUBLIC_ORIGIN||new URL(request.url).origin,user.organizationId);
    // Cada invitación es un mail que manda Clerk: tope por tienda por hora y por día. Se cuentan al
    // enviarlas, así las que después se cancelan también suman.
    const limited=await hitRateLimits([
      {bucket:`team-invite:hour:${user.id}`,limit:TEAM_INVITES_PER_HOUR,windowSeconds:3600},
      {bucket:`team-invite:day:${user.id}`,limit:TEAM_INVITES_PER_DAY,windowSeconds:86400},
    ]);
    if(limited) throw new HttpError(429,'team_invite_rate_limited',{retryAfterSeconds:limited.retryAfterSeconds});
    // Clerk no reenvía el mismo mail: se cancela la anterior y se manda otra con el mismo acceso.
    if(replaced) await client.organizations.revokeOrganizationInvitation({organizationId,invitationId:replaced.id,requestingUserId:user.clerkUserId});
    invitationInFlight=true;
    const invitation=await client.organizations.createOrganizationInvitation({organizationId:user.organizationId,emailAddress:email,role,inviterUserId:user.clerkUserId,expiresInDays:14,redirectUrl});
    invitationInFlight=false;
    if(permissions) await savedInvitePermissions(user.id,email,permissions,user.clerkUserId);
    const allowed=receivable(given).map(group=>group.id);
    if(body.notices) await saveNotices(user.id,inviteKey(email),normalizeNotices(body.notices).filter(id=>allowed.includes(id)),user.clerkUserId);
    await recordHistory(user.id,{action:replaced||body.again?'reinvited':'invited',actor:await nameOf(user.clerkUserId),name:email,email,after:given});
    return {ok:true,id:invitation.id};
  } catch(error) {
    if(error instanceof HttpError) throw error;
    return failure(invitationInFlight?'invitation_status_unknown':'team_unavailable',503);
  }
  finally {
    // A provider timeout can mean the email was sent: retain the lease and do
    // not retry automatically. The next attempt re-reads provider invitations.
    if(token&&!invitationInFlight) await releaseTeamAdmission(user.id,token).catch(()=>undefined);
  }
});

export const PATCH=route({access:'manager',body:RoleBody,invalidBody:'invalid_data'},async({user,body})=>{
  if(!user.organizationId) return failure('forbidden',403);
  const organizationId=user.organizationId;
  const permissions=body.permissions?normalizePermissions(body.permissions):null;
  if(body.permissions&&!permissions) return failure('invalid_data');
  if(!permissions&&!body.role) return failure('invalid_data');
  const after=permissions??effectivePermissions(body.role==='org:admin'?'admin':'member',null),mine=await permissionsFor(user);
  if(!withinReach(mine,after)) return failure('over_reach',403);
  const allowed=receivable(after).map(group=>group.id),chosen=body.notices?normalizeNotices(body.notices).filter(id=>allowed.includes(id)):null;
  // Lo que cambió, para guardarlo y anotarlo en el historial.
  const settle=async(target:{key:string;name:string;email:string;before:Permissions},saveAccess:()=>Promise<void>)=>{
    if(!withinReach(mine,target.before)) return failure('above_you',403);
    const previous=(await listNotices(user.id)).get(target.key)??[],actor=await nameOf(user.clerkUserId);
    if(!samePermissions(target.before,after)) {
      await saveAccess();
      await recordHistory(user.id,{action:'access',actor,name:target.name,email:target.email,before:target.before,after});
    }
    const next=chosen??previous.filter(id=>allowed.includes(id));
    if(next.join()!==previous.join()) {
      await saveNotices(user.id,target.key,next,user.clerkUserId);
      if(chosen) await recordHistory(user.id,{action:'notices',actor,name:target.name,email:target.email});
    }
    return {ok:true};
  };
  // Invitación pendiente: los permisos quedan guardados para cuando la persona entre.
  if(!body.userId) {
    const email=(body.email||'').trim().toLowerCase();
    if(!permissions||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return failure('invalid_data');
    const before=(await listPermissions(user.id)).byEmail(email)??effectivePermissions('member',null);
    return settle({key:inviteKey(email),name:email,email,before},()=>savedInvitePermissions(user.id,email,permissions,user.clerkUserId));
  }
  const userId=body.userId;
  if(userId===user.ownerClerkUserId) return failure('owner_is_protected',409);
  if(userId===user.clerkUserId) return failure('self_role_is_protected',409);
  try {
    const client=await clerkClient(),target=await memberAccess(client,user.id,organizationId,userId);
    if(!target) return failure('member_not_found',404);
    return await settle({key:userId,name:target.name,email:target.email,before:target.permissions},async()=>{
      // Primero se guarda el acceso: si Clerk falla después, la persona ya no ve de más.
      if(permissions) await savePermissions(user.id,userId,permissions,user.clerkUserId);
      // Cambio de rol sin áreas: vuelve a los permisos de su rol.
      else await deletePermissions(user.id,userId);
      if(target.email) await deleteInvitePermissions(user.id,target.email);
      forgetPermissionsCache(user.id);
      await client.organizations.updateOrganizationMembership({organizationId,userId,role:permissions?roleFor(permissions):body.role!});
    });
  } catch(error) {if(error instanceof HttpError) throw error;return failure('team_update_failed',503);}
});

export const DELETE=route({access:'manager',body:RemoveBody,invalidBody:'invalid_data'},async({user,body})=>{
  if(!user.organizationId) return failure('forbidden',403);
  const organizationId=user.organizationId;
  const text=(key:string)=>typeof body[key]==='string'?String(body[key]).trim():'';
  const invitationId=text('invitationId'),userId=text('userId'),dismiss=text('dismiss').toLowerCase();
  if(!invitationId&&!userId&&!dismiss) return failure('invalid_data');
  if(userId&&userId===user.ownerClerkUserId) return failure('owner_is_protected',409);
  if(userId&&userId===user.clerkUserId) return failure('self_removal_is_protected',409);
  try {
    const client=await clerkClient(),mine=await permissionsFor(user),actor=await nameOf(user.clerkUserId);
    const forget=async(email:string)=>{await deleteInvitePermissions(user.id,email);await deleteNotices(user.id,inviteKey(email));};
    if(invitationId) {
      const invitation=await client.organizations.getOrganizationInvitation({organizationId,invitationId}),email=invitation.emailAddress.toLowerCase();
      if(!withinReach(mine,effectivePermissions(invitation.role==='org:admin'?'admin':'member',(await listPermissions(user.id)).byEmail(email)))) return failure('above_you',403);
      await client.organizations.revokeOrganizationInvitation({organizationId,invitationId,requestingUserId:user.clerkUserId||undefined});
      await forget(email);
      await recordHistory(user.id,{action:'cancelled',actor,name:email,email});
      return {ok:true};
    }
    // Una invitación vencida que ya no interesa: solo se saca de la lista.
    if(!userId) {
      const {memberships,invitations}=await teamSnapshot(client,user);
      if(![...memberships.map(item=>item.publicUserData?.identifier||''),...invitations.map(item=>item.emailAddress)].some(email=>email.toLowerCase()===dismiss)) await forget(dismiss);
      await recordHistory(user.id,{action:'dismissed',actor,name:dismiss,email:dismiss});
      return {ok:true};
    }
    const target=await memberAccess(client,user.id,organizationId,userId);
    if(!target) return failure('member_not_found',404);
    if(!withinReach(mine,target.permissions)) return failure('above_you',403);
    await client.organizations.deleteOrganizationMembership({organizationId,userId});
    await deletePermissions(user.id,userId);await deleteNotices(user.id,userId);
    if(target.email) await forget(target.email.toLowerCase());
    forgetPermissionsCache(user.id);
    await recordHistory(user.id,{action:'removed',actor,name:target.name,email:target.email,before:target.permissions});
    return {ok:true};
  } catch(error) {if(error instanceof HttpError) throw error;return failure('team_update_failed',503);}
});
