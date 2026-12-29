import type { Permissions } from './team-permissions';

export type HistoryAction='invited'|'reinvited'|'joined'|'access'|'notices'|'removed'|'cancelled'|'dismissed';
export type HistoryEntry={id:number;at:string;action:HistoryAction;actor:string|null;name:string;email:string|null;before:Permissions|null;after:Permissions|null};

// Qué pasó, en una frase. «Sacar de la lista» una invitación vencida no se muestra: no cambió ningún acceso.
export function historyText({action,actor,name}:HistoryEntry):string|null {
  const who=actor||'Alguien del equipo';
  if(action==='invited') return `${who} invitó a ${name}`;
  if(action==='reinvited') return `${who} volvió a invitar a ${name}`;
  if(action==='joined') return `${name} aceptó la invitación y entró`;
  if(action==='access') return `${who} cambió el acceso de ${name}`;
  if(action==='notices') return `${who} cambió los mails que recibe ${name}`;
  if(action==='removed') return `${who} le quitó el acceso a ${name}`;
  if(action==='cancelled') return `${who} canceló la invitación de ${name}`;
  return null;
}

// Invitaciones que vencieron sin respuesta: las de los últimos 60 días, una por correo, sin las que ya se volvieron a
// mandar, las de quien ya entró ni las que se sacaron de la lista.
const KEEP_DAYS=60;
export function expiredInvitations<T extends {emailAddress:string;createdAt:number;expiresAt:number}>(list:T[],input:{members:string[];pending:string[];history:Pick<HistoryEntry,'action'|'email'|'at'>[];now?:number}):T[] {
  const now=input.now??Date.now(),taken=new Set([...input.members,...input.pending].map(email=>email.toLowerCase())),found=new Map<string,T>();
  for(const item of [...list].sort((a,b)=>b.expiresAt-a.expiresAt)) {
    const email=item.emailAddress.toLowerCase();
    if(item.expiresAt>now||now-item.expiresAt>KEEP_DAYS*86_400_000||taken.has(email)||found.has(email)) continue;
    if(input.history.some(entry=>(entry.action==='dismissed'||entry.action==='cancelled'||entry.action==='removed')&&entry.email?.toLowerCase()===email&&Date.parse(entry.at)>=item.createdAt)) continue;
    found.set(email,item);
  }
  return [...found.values()];
}
