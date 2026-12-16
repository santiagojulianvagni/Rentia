import { database } from '../db/client';
import { allowsRequest, effectivePermissions, normalizePermissions, type AreaId, type Permissions } from '../lib/team-permissions';
import type { RentiaUser } from '../lib/session';

// Permisos del equipo guardados en la base. La persona se identifica por su id de Clerk; una
// invitación, por su email (se pasa a la persona la primera vez que entra).
const emailKey = (email: string) => `email:${email.trim().toLowerCase()}`;

export async function readPermissions(storeUserId: string, memberKey: string) {
  const row = await database().prepare('SELECT permissions FROM team_permissions WHERE user_id=? AND member_key=?').bind(storeUserId, memberKey).first<{ permissions: unknown }>();
  if (!row) return null;
  const value = typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions;
  return normalizePermissions(value);
}

export async function savePermissions(storeUserId: string, memberKey: string, permissions: Permissions, updatedBy: string | null, now = new Date()) {
  await database().prepare(`INSERT INTO team_permissions (user_id,member_key,permissions,updated_at,updated_by) VALUES (?,?,?::jsonb,?,?)
    ON CONFLICT(user_id,member_key) DO UPDATE SET permissions=excluded.permissions,updated_at=excluded.updated_at,updated_by=excluded.updated_by`)
    .bind(storeUserId, memberKey, JSON.stringify(permissions), now.toISOString(), updatedBy).run();
}

export async function deletePermissions(storeUserId: string, memberKey: string) {
  await database().prepare('DELETE FROM team_permissions WHERE user_id=? AND member_key=?').bind(storeUserId, memberKey).run();
}

export const savedInvitePermissions = (storeUserId: string, email: string, permissions: Permissions, updatedBy: string | null) => savePermissions(storeUserId, emailKey(email), permissions, updatedBy);
export const deleteInvitePermissions = (storeUserId: string, email: string) => deletePermissions(storeUserId, emailKey(email));

export async function listPermissions(storeUserId: string) {
  const rows = await database().prepare('SELECT member_key,permissions FROM team_permissions WHERE user_id=?').bind(storeUserId).all<{ member_key: string; permissions: unknown }>();
  const map = new Map<string, Permissions>();
  for (const row of rows.results) {
    const value = normalizePermissions(typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions);
    if (value) map.set(row.member_key, value);
  }
  return { byMember: (clerkUserId: string) => map.get(clerkUserId) ?? null, byEmail: (email: string) => map.get(emailKey(email)) ?? null };
}

// Permisos a medida de quien hace el pedido (null: los de su rol). Si todavía tiene los de su
// invitación, se pasan a su id la primera vez.
async function customPermissions(user: Pick<RentiaUser, 'id' | 'role' | 'clerkUserId' | 'email'>) {
  if (user.role === 'owner' || !user.clerkUserId) return null;
  const own = await readPermissions(user.id, user.clerkUserId);
  if (own) return own;
  const invited = user.email ? await readPermissions(user.id, emailKey(user.email)) : null;
  if (invited) {
    await savePermissions(user.id, user.clerkUserId, invited, null);
    await deletePermissions(user.id, emailKey(user.email));
  }
  return invited;
}

// Cache corto por proceso: los permisos se consultan en cada pedido del panel.
const cache = new Map<string, { value: Permissions | null; expires: number }>();
const TTL_MS = 15_000;
export function forgetPermissionsCache(storeUserId?: string) {
  if (!storeUserId) { cache.clear(); return; }
  for (const key of cache.keys()) if (key.startsWith(`${storeUserId}:`)) cache.delete(key);
}

export async function permissionsFor(user: Pick<RentiaUser, 'id' | 'role' | 'clerkUserId' | 'email'>) {
  if (user.role === 'owner') return effectivePermissions('owner', null);
  const key = `${user.id}:${user.clerkUserId ?? ''}`;
  const now = Date.now();
  const hit = cache.get(key);
  const custom = hit && hit.expires > now ? hit.value : await customPermissions(user);
  if (!hit || hit.expires <= now) cache.set(key, { value: custom, expires: now + TTL_MS });
  return effectivePermissions(user.role, custom);
}

export async function canUseArea(user: Pick<RentiaUser, 'id' | 'role' | 'clerkUserId' | 'email'>, area: AreaId, access: 'view' | 'edit') {
  const permissions = await permissionsFor(user);
  return access === 'edit' ? permissions[area] === 'edit' : permissions[area] !== 'none';
}

export async function allowsUserRequest(user: Pick<RentiaUser, 'id' | 'role' | 'clerkUserId' | 'email'>, pathname: string, method: string) {
  return allowsRequest(await permissionsFor(user), pathname, method);
}

// Para los chequeos que no pasan por route() (conexiones, contactos de carritos, plan): ¿edita el área?
export const canEditArea = (user: Pick<RentiaUser, 'id' | 'role' | 'clerkUserId' | 'email'>, area: AreaId) => canUseArea(user, area, 'edit');
