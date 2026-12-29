import { database } from '../db/client';
import { allowsRequest, effectivePermissions, lowerOf, normalizePermissions, type AreaId, type Permissions } from '../lib/team-permissions';
import type { RentiaUser } from '../lib/session';
import { recordHistory } from './team-history';
import { memberIdentity } from './team-member';
import { claimNotices } from './team-notices';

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

// Permisos a medida de quien hace el pedido (null: los de su rol). Si todavía tiene los de su invitación, se pasan a su
// id la primera vez que entra. La invitación se reconoce por los correos de esa persona en Clerk. Si Clerk no responde,
// el pedido falla: nunca se le muestra de más a alguien que quizás tiene un acceso limitado.
async function customPermissions(user: Pick<RentiaUser, 'id' | 'role' | 'clerkUserId'>) {
  if (user.role === 'owner' || !user.clerkUserId) return null;
  const own = await readPermissions(user.id, user.clerkUserId);
  if (own) return own;
  const waiting = await database().prepare("SELECT member_key FROM team_permissions WHERE user_id=? AND member_key LIKE 'email:%'").bind(user.id).all<{ member_key: string }>();
  if (!waiting.results.length) return null;
  const person = await memberIdentity(user.clerkUserId);
  const email = person.emails.find(item => waiting.results.some(row => row.member_key === emailKey(item)));
  if (!email) return null;
  const invited = await readPermissions(user.id, emailKey(email));
  if (!invited) return null;
  await savePermissions(user.id, user.clerkUserId, invited, null);
  await deletePermissions(user.id, emailKey(email));
  await claimNotices(user.id, email, user.clerkUserId);
  await recordHistory(user.id, { action: 'joined', actor: null, name: person.name, email, after: invited });
  return invited;
}

// Cache corto por proceso: los permisos se consultan en cada pedido del panel.
const cache = new Map<string, { value: Permissions | null; expires: number }>();
const TTL_MS = 15_000;
export function forgetPermissionsCache(storeUserId?: string) {
  if (!storeUserId) { cache.clear(); return; }
  for (const key of cache.keys()) if (key.startsWith(`${storeUserId}:`)) cache.delete(key);
}

type Who = Pick<RentiaUser, 'id' | 'role' | 'clerkUserId'> & Pick<Partial<RentiaUser>, 'viewAs' | 'realRole'>;
// En «Ver como», los permisos de esa persona pero nunca por encima de los propios: una cookie inventada no suma nada.
export async function permissionsFor(user: Who): Promise<Permissions> {
  return user.viewAs ? lowerOf(await ownPermissions({ ...user, role: user.realRole ?? 'member' }), user.viewAs) : ownPermissions(user);
}

export async function ownPermissions(user: Pick<RentiaUser, 'id' | 'role' | 'clerkUserId'>) {
  if (user.role === 'owner') return effectivePermissions('owner', null);
  const key = `${user.id}:${user.clerkUserId ?? ''}`;
  const now = Date.now();
  const hit = cache.get(key);
  const custom = hit && hit.expires > now ? hit.value : await customPermissions(user);
  if (!hit || hit.expires <= now) cache.set(key, { value: custom, expires: now + TTL_MS });
  return effectivePermissions(user.role, custom);
}

export async function canUseArea(user: Who, area: AreaId, access: 'view' | 'edit') {
  const permissions = await permissionsFor(user);
  return access === 'edit' ? permissions[area] === 'edit' : permissions[area] !== 'none';
}

export async function allowsUserRequest(user: Who, pathname: string, method: string) {
  return allowsRequest(await permissionsFor(user), pathname, method);
}

// Para los chequeos que no pasan por route() (conexiones, contactos de carritos, plan): ¿edita el área?
// En «Ver como» no se cambia nada.
export const canEditArea = async (user: Who, area: AreaId) => !user.viewAs && canUseArea(user, area, 'edit');
