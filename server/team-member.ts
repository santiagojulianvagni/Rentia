// Quién es, según Clerk, la persona del equipo que está entrando: sus correos verificados y su nombre. RentiaUser.email es
// siempre el del dueño de la tienda, así que no sirve para reconocer una invitación.
export type MemberIdentity={emails:string[];name:string};
async function fromClerk(clerkUserId:string):Promise<MemberIdentity> {
  const {clerkClient}=await import('@clerk/nextjs/server');
  const user=await (await clerkClient()).users.getUser(clerkUserId);
  const emails=user.emailAddresses.filter(item=>item.verification?.status==='verified').map(item=>item.emailAddress.toLowerCase());
  return {emails,name:[user.firstName,user.lastName].filter(Boolean).join(' ')||emails[0]||'Alguien del equipo'};
}
let reader=fromClerk;
export const setMemberReader=(next:typeof fromClerk|null)=>{reader=next??fromClerk;known.clear();};
const known=new Map<string,{value:MemberIdentity;expires:number}>();
const TTL_MS=10*60_000;
export async function memberIdentity(clerkUserId:string,now=Date.now()) {
  const hit=known.get(clerkUserId);
  if(hit&&hit.expires>now) return hit.value;
  const value=await reader(clerkUserId);
  if(known.size>=5000) known.clear();
  known.set(clerkUserId,{value,expires:now+TTL_MS});
  return value;
}
