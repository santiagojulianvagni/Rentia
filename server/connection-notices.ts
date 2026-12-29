import { listAllConnectionRecords, type ConnectionRecord } from '../db/connections';
import { connectionState, isConnectionKey, type ConnectionKey } from '../lib/connections';
import { connectionsEmail, type ConnectionTrouble } from '../lib/email/connections-email';
import { sendEmail } from '../lib/email/send';
import { notifyMany, storeName, type Sender } from '../lib/notifications';
import { baseFact } from './connections-view';

// Mail de la mañana cuando una conexión perdió el permiso o está por vencer. Una demora de la plataforma no manda
// mail: se arregla sola y la tienda no puede hacer nada.
const TIME_LIMIT=20_000,DAY=86_400_000;
// Un corte viejo ya no es novedad (por ejemplo, de una tienda que dejó de usar esa plataforma).
const RECENT=30*DAY;

export function connectionTroubles(rows:ConnectionRecord[],now:number):Array<ConnectionTrouble&{ref:string}> {
  return rows.flatMap((row):Array<ConnectionTrouble&{ref:string}>=>{
    if(!isConnectionKey(row.provider))return [];
    const key:ConnectionKey=row.provider,fact=baseFact({...row,provider:key}),{kind}=connectionState(fact,false,now);
    if(kind==='reconnect'&&now-Date.parse(fact.lastAt||row.connected_at)<RECENT)return [{key,kind,lastAt:fact.lastAt,until:null,ref:`${key}:${fact.lastAt||row.connected_at}`}];
    if(kind==='expiring')return [{key,kind,lastAt:fact.lastAt,until:row.permission_until,ref:`${key}:${row.permission_until!.slice(0,10)}`}];
    return [];
  });
}

export async function dailyConnectionNotices(now=new Date(),send:Sender=sendEmail) {
  const result={sent:0,checked:0},started=Date.now(),byUser=new Map<string,ConnectionRecord[]>();
  for(const row of await listAllConnectionRecords())byUser.set(row.user_id,[...byUser.get(row.user_id)||[],row]);
  for(const [userId,rows] of byUser) {
    const troubles=connectionTroubles(rows,now.getTime());
    if(!troubles.length)continue;
    if(Date.now()-started>TIME_LIMIT)break;
    result.checked++;
    const kindOf=(item:ConnectionTrouble)=>item.kind==='reconnect'?'connection_lost':'connection_expiring';
    const sent=await notifyMany(userId,troubles.map(item=>({kind:kindOf(item),ref:item.ref})),(account,fresh)=>connectionsEmail({ownerName:account.owner_name,storeName:storeName(account),items:troubles.filter(item=>fresh.some(row=>row.kind===kindOf(item)&&row.ref===item.ref)),now}),send);
    if(sent.sent)result.sent++;
  }
  return result;
}
