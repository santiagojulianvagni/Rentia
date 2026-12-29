import { auth, clerkClient } from '@clerk/nextjs/server';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { Permissions } from './team-permissions';
import { VIEW_AS_COOKIE, readViewAs } from './view-as';
import { createAppSession, deleteAppSession, getAccount, getSessionUser, getStoreIdentityByAccount, getStoreIdentityByOrganization, getStoreIdentityByOwner } from '../db/database';

const COOKIE_NAME = 'rentia_session';
const SESSION_SECONDS = 60 * 60 * 24 * 30;

async function hashToken(token:string) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

function createToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
}

export type RentiaUser = {
  id:string;
  email:string;
  name:string;
  role:'owner'|'admin'|'member';
  clerkUserId:string|null;
  organizationId:string|null;
  ownerClerkUserId:string|null;
  authProvider:'clerk'|'legacy';
  // «Ver como»: quien maneja el equipo mira Rentia con los permisos de otra persona. role queda en 'member' y realRole
  // guarda el suyo. Solo saca permisos, nunca suma (server/team-permissions.ts).
  viewAs?:Permissions;
  viewAsName?:string;
  realRole?:'owner'|'admin'|'member';
};

async function withViewAs(user:RentiaUser):Promise<RentiaUser> {
  const view=readViewAs((await cookies()).get(VIEW_AS_COOKIE)?.value);
  return view?{...user,role:'member',realRole:user.role,viewAs:view.permissions,viewAsName:view.name}:user;
}

// Role of a member who is not the store's owner. The session token carries it for the active
// organization (Clerk renews the token about every minute, so removals and downgrades still apply
// within a minute). Only without that claim is Clerk's API asked, and the answer is kept for a
// short while, so no request pattern turns into one API call per request.
const MEMBER_ROLE_TTL_MS=30_000;
const memberRoles=new Map<string,{role:string|null;expires:number}>();
export async function memberRole(organizationId:string,userId:string,sessionRole?:string|null) {
  if(sessionRole) return sessionRole;
  const key=`${organizationId}:${userId}`,now=Date.now();
  const cached=memberRoles.get(key);
  if(cached&&cached.expires>now) return cached.role;
  const client=await clerkClient();
  const memberships=await client.organizations.getOrganizationMembershipList({organizationId,userId:[userId],limit:1});
  const role=memberships.data[0]?.role??null;
  if(memberRoles.size>=5000) memberRoles.clear();
  memberRoles.set(key,{role,expires:now+MEMBER_ROLE_TTL_MS});
  return role;
}

export async function getRentiaUser():Promise<RentiaUser|null> {
  try {
    const clerkAuth=await auth();
    if (clerkAuth.userId) {
      const link=clerkAuth.orgId
        ? await getStoreIdentityByOrganization(clerkAuth.orgId)
        : await getStoreIdentityByOwner(clerkAuth.userId);
      if (link) {
        let role:RentiaUser['role']='owner';
        if(link.owner_clerk_user_id!==clerkAuth.userId) {
          const membershipRole=await memberRole(link.clerk_organization_id,clerkAuth.userId,clerkAuth.orgId===link.clerk_organization_id?clerkAuth.orgRole:undefined);
          if(!membershipRole) return null;
          role=membershipRole==='org:admin'?'admin':'member';
        }
        const account=await getAccount(link.store_user_id);
        if (account) return await withViewAs({
          id:account.user_id,
          email:account.email,
          name:account.owner_name,
          role,
          clerkUserId:clerkAuth.userId,
          organizationId:link.clerk_organization_id,
          ownerClerkUserId:link.owner_clerk_user_id,
          authProvider:'clerk',
        });
      }
      return null;
    }
  } catch {
    // Keep the existing cookie session available during the migration window.
  }
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (token) {
    const session = await getSessionUser(await hashToken(token));
    if (session) {
      // Revocation must not be bypassed by an old migration cookie.
      // Accounts not yet linked to Clerk retain their legacy sign-in path.
      if (await getStoreIdentityByAccount(session.user_id)) return null;
      const account = await getAccount(session.user_id);
      if (account) return {id:account.user_id,email:account.email,name:account.owner_name,role:'owner',clerkUserId:null,organizationId:null,ownerClerkUserId:null,authProvider:'legacy'};
    }
  }
  return null;
}

export function canManageRentia(user:RentiaUser) {
  return user.role==='owner'||user.role==='admin';
}

export async function createRentiaSession(userId:string) {
  const token = createToken();
  const expires = new Date(Date.now()+SESSION_SECONDS*1000);
  await createAppSession(userId,await hashToken(token),expires.toISOString());
  return token;
}

export function applySessionCookie(response:NextResponse, token:string) {
  response.cookies.set(COOKIE_NAME,token,{httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:SESSION_SECONDS});
  return response;
}

export async function clearRentiaSession(response:NextResponse) {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (token) await deleteAppSession(await hashToken(token));
  response.cookies.set(COOKIE_NAME,'',{httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:0});
  return response;
}
