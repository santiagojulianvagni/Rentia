import { database } from '../db/client';
import { canReceive, groupOfKind, normalizeNotices, type NoticeGroup } from '../lib/team-notices';
import { effectivePermissions, type Permissions } from '../lib/team-permissions';

// Qué mails recibe cada persona del equipo. El dueño los recibe siempre (con sus interruptores de cada sección).
const parse=(value:unknown)=>normalizeNotices(typeof value==='string'?JSON.parse(value):value);
export const inviteKey=(email:string)=>`email:${email.trim().toLowerCase()}`;

export async function saveNotices(storeUserId:string,memberKey:string,groups:NoticeGroup[],updatedBy:string|null,now=new Date()) {
  if(!groups.length) return deleteNotices(storeUserId,memberKey);
  await database().prepare(`INSERT INTO team_notices (user_id,member_key,groups,updated_at,updated_by) VALUES (?,?,?::jsonb,?,?)
    ON CONFLICT(user_id,member_key) DO UPDATE SET groups=excluded.groups,updated_at=excluded.updated_at,updated_by=excluded.updated_by`)
    .bind(storeUserId,memberKey,JSON.stringify(groups),now.toISOString(),updatedBy).run();
}
export async function deleteNotices(storeUserId:string,memberKey:string) {
  await database().prepare('DELETE FROM team_notices WHERE user_id=? AND member_key=?').bind(storeUserId,memberKey).run();
}
export async function listNotices(storeUserId:string) {
  const rows=await database().prepare('SELECT member_key,groups FROM team_notices WHERE user_id=?').bind(storeUserId).all<{member_key:string;groups:unknown}>();
  return new Map(rows.results.map(row=>[row.member_key,parse(row.groups)]));
}
// Al aceptar la invitación, los avisos elegidos pasan a la persona.
export async function claimNotices(storeUserId:string,email:string,clerkUserId:string) {
  const groups=(await listNotices(storeUserId)).get(inviteKey(email));
  if(!groups) return;
  await saveNotices(storeUserId,clerkUserId,groups,null);
  await deleteNotices(storeUserId,inviteKey(email));
}

// Avisos que la tienda tiene apagados para todos (cada uno se prende en su sección).
export async function mailsOff(storeUserId:string):Promise<NoticeGroup[]> {
  const row=await database().prepare('SELECT a.cart_mail,a.dispatch_mail,s.weekly_email,s.alert_email FROM accounts a LEFT JOIN alert_settings s ON s.user_id=a.user_id WHERE a.user_id=?').bind(storeUserId).first<Record<string,unknown>>();
  if(!row) return [];
  return [row.cart_mail===false?'carritos':null,row.dispatch_mail===false?'despachos':null,row.weekly_email===true?null:'semanal',row.alert_email===true?null:'urgente'].filter((id):id is NoticeGroup=>id!==null);
}

export type Recipient={key:string;email:string;name:string|null};
export type Person={userId:string;email:string;name:string|null;admin:boolean};
// Quién sigue en el equipo, según Clerk: a quien ya no está no le llega nada aunque haya quedado anotado.
async function clerkTeam(organizationId:string):Promise<Person[]> {
  const {clerkClient}=await import('@clerk/nextjs/server');
  const client=await clerkClient(),people:Person[]=[];
  for(let offset=0;;offset+=100) {
    const page=await client.organizations.getOrganizationMembershipList({organizationId,limit:100,offset});
    for(const item of page.data) {
      const profile=item.publicUserData;
      if(profile?.userId&&profile.identifier) people.push({userId:profile.userId,email:profile.identifier,name:profile.firstName||null,admin:item.role==='org:admin'});
    }
    if(offset+page.data.length>=page.totalCount||!page.data.length) return people;
  }
}
let readTeam=clerkTeam;
export const setTeamReader=(reader:typeof clerkTeam|null)=>{readTeam=reader??clerkTeam;};

// A quién más del equipo le toca este mail. Si algo falla, sale solo para el dueño, como siempre.
export async function teamRecipients(storeUserId:string,kinds:string[]):Promise<Recipient[]> {
  const groups=[...new Set(kinds.map(groupOfKind))];
  if(!groups.length||groups.some(group=>group===null)) return [];
  try {
    const chosen=[...await listNotices(storeUserId)].filter(([key,list])=>!key.startsWith('email:')&&groups.every(group=>list.includes(group!)));
    if(!chosen.length) return [];
    const link=await database().prepare('SELECT clerk_organization_id,owner_clerk_user_id FROM store_identity_links WHERE store_user_id=?').bind(storeUserId).first<{clerk_organization_id:string;owner_clerk_user_id:string}>();
    if(!link) return [];
    const {listPermissions}=await import('./team-permissions');
    const [people,saved]=await Promise.all([readTeam(link.clerk_organization_id),listPermissions(storeUserId)]);
    return people.filter(person=>{
      if(person.userId===link.owner_clerk_user_id||!person.email.includes('@')||!chosen.some(([key])=>key===person.userId)) return false;
      const permissions:Permissions=effectivePermissions(person.admin?'admin':'member',saved.byMember(person.userId));
      return groups.every(group=>canReceive(permissions,group!));
    }).map(person=>({key:person.userId,email:person.email,name:person.name}));
  } catch { return []; }
}
