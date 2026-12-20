import { clerkClient } from '@clerk/nextjs/server';
import { z } from 'zod';
import { AREA_IDS, effectivePermissions, normalizePermissions, type Permissions } from '../../../lib/team-permissions';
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
const InviteBody=z.object({email:z.string(),role:Role.optional(),permissions:PermissionsInput.optional()});
// Cambiar el acceso de una persona (userId) o de una invitación pendiente (email): por rol o por áreas.
const RoleBody=z.object({userId:z.string().optional(),email:z.string().optional(),role:Role.optional(),permissions:PermissionsInput.optional()});
// Con todas las áreas en "edita" es administrador en Clerk; si no, miembro (los permisos por área deciden).
const roleFor=(permissions:Permissions)=>AREA_IDS.every(area=>permissions[area]==='edit')?'org:admin' as const:'org:member' as const;
const RemoveBody=z.record(z.string(),z.unknown());
type Client=Awaited<ReturnType<typeof clerkClient>>;

// Última vez que entró cada persona (Clerk guarda lastSignInAt). Solo se pide para quien gestiona el
// equipo; si Clerk falla, la pantalla sigue sin ese dato.
async function lastSignIns(client:Client,userIds:string[]) {
  const found=new Map<string,number>();
  try {
    for(let index=0;index<userIds.length;index+=100) {
      const page=await client.users.getUserList({userId:userIds.slice(index,index+100),limit:100});
      for(const item of page.data) if(typeof item.lastSignInAt==='number'&&item.lastSignInAt>0) found.set(item.id,item.lastSignInAt);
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
    const saved=await listPermissions(user.id);
    const mine=await permissionsFor(user);
    const signIns=mine.equipo==='edit'?await lastSignIns(client,memberships.map(item=>item.publicUserData?.userId||'').filter(Boolean)):new Map<string,number>();
    return {
      members:memberships.map(membership=>{
        const profile=membership.publicUserData;
        const owner=profile?.userId===user.ownerClerkUserId;
        const lastSignInAt=signIns.get(profile?.userId||'');
        return {userId:profile?.userId||'',name:[profile?.firstName,profile?.lastName].filter(Boolean).join(' ')||profile?.identifier||'Usuario',email:profile?.identifier||'',imageUrl:profile?.imageUrl||'',role:owner?'owner':membership.role,roleLabel:roleLabel(membership.role,owner),owner,createdAt:membership.createdAt,...(lastSignInAt?{lastSignInAt}:{}),
          permissions:effectivePermissions(owner?'owner':membership.role==='org:admin'?'admin':'member',owner?null:saved.byMember(profile?.userId||''))};
      }),
      invitations:invitations.map(invitation=>({id:invitation.id,email:invitation.emailAddress,role:invitation.role,roleLabel:roleLabel(invitation.role,false),status:invitation.status,createdAt:invitation.createdAt,expiresAt:invitation.expiresAt,
        permissions:effectivePermissions(invitation.role==='org:admin'?'admin':'member',saved.byEmail(invitation.emailAddress))})),
      canManage:mine.equipo==='edit',permissions:mine,currentRole:user.role,currentUserId:user.clerkUserId,capacity,
    };
  } catch {return failure('team_unavailable',503);}
});

export const POST=route({access:'manager',body:InviteBody,invalidBody:'invalid_data'},async({user,body,request})=>{
  if(!user.organizationId||!user.clerkUserId) return failure('forbidden',403);
  const email=body.email.trim().toLowerCase();
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return failure('invalid_email');
  let token:string|null=null;
  let invitationInFlight=false;
  try {
    token=await acquireTeamAdmission(user.id);
    if(!token) return failure('team_busy',409);
    const client=await clerkClient();
    const {memberships,invitations,capacity}=await teamSnapshot(client,user);
    if(memberships.some(item=>item.publicUserData?.identifier?.toLowerCase()===email)||invitations.some(item=>item.emailAddress.toLowerCase()===email)) return failure('already_invited',409);
    if(capacity.limit===null) return failure('team_limit_unconfigured',409);
    if(capacity.remaining===0) throw new HttpError(409,'team_limit_reached',{capacity});
    if(!await renewTeamAdmission(user.id,token)) return failure('team_busy',409);
    // Clerk no acepta un límite mayor al de su plan: se pide el cupo del plan de Rentia (sin pasar el
    // tope de Clerk) y, si Clerk lo rechaza, el tope viejo. Si con eso no entra nadie más, se avisa.
    const organizationId=user.organizationId;
    const candidates=clerkMemberLimits(capacity.limit).filter(limit=>limit>capacity.used);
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
    invitationInFlight=true;
    const permissions=body.permissions?normalizePermissions(body.permissions):null;
    if(body.permissions&&!permissions) return failure('invalid_data');
    const invitation=await client.organizations.createOrganizationInvitation({organizationId:user.organizationId,emailAddress:email,role:permissions?roleFor(permissions):body.role??'org:member',inviterUserId:user.clerkUserId,expiresInDays:14,redirectUrl});
    invitationInFlight=false;
    if(permissions) await savedInvitePermissions(user.id,email,permissions,user.clerkUserId);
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
  const permissions=body.permissions?normalizePermissions(body.permissions):null;
  if(body.permissions&&!permissions) return failure('invalid_data');
  if(!permissions&&!body.role) return failure('invalid_data');
  // Invitación pendiente: los permisos quedan guardados para cuando la persona entre.
  if(!body.userId) {
    const email=(body.email||'').trim().toLowerCase();
    if(!permissions||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return failure('invalid_data');
    await savedInvitePermissions(user.id,email,permissions,user.clerkUserId);
    return {ok:true};
  }
  if(body.userId===user.ownerClerkUserId) return failure('owner_is_protected',409);
  if(body.userId===user.clerkUserId) return failure('self_role_is_protected',409);
  try {
    const client=await clerkClient();
    const role=permissions?roleFor(permissions):body.role!;
    await client.organizations.updateOrganizationMembership({organizationId:user.organizationId,userId:body.userId,role});
    if(permissions) await savePermissions(user.id,body.userId,permissions,user.clerkUserId);
    // Cambio de rol sin áreas: vuelve a los permisos de su rol.
    else await deletePermissions(user.id,body.userId);
    forgetPermissionsCache(user.id);
    return {ok:true};
  } catch {return failure('team_update_failed',503);}
});

export const DELETE=route({access:'manager',body:RemoveBody,invalidBody:'invalid_data'},async({user,body})=>{
  if(!user.organizationId) return failure('forbidden',403);
  if(typeof body.invitationId!=='string'||!body.invitationId) {
    if(typeof body.userId!=='string'||!body.userId) return failure('invalid_data');
    if(body.userId===user.ownerClerkUserId) return failure('owner_is_protected',409);
    if(body.userId===user.clerkUserId) return failure('self_removal_is_protected',409);
  }
  try {
    const client=await clerkClient();
    if(typeof body.invitationId==='string'&&body.invitationId) {
      await client.organizations.revokeOrganizationInvitation({organizationId:user.organizationId,invitationId:body.invitationId,requestingUserId:user.clerkUserId||undefined});
      if(typeof body.email==='string'&&body.email) await deleteInvitePermissions(user.id,body.email);
      return {ok:true};
    }
    await client.organizations.deleteOrganizationMembership({organizationId:user.organizationId,userId:String(body.userId)});
    await deletePermissions(user.id,String(body.userId));
    forgetPermissionsCache(user.id);
    return {ok:true};
  } catch {return failure('team_update_failed',503);}
});
