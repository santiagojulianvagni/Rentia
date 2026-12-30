import { database, type Statement } from './client';
import { ARGENTINA_DAY_SQL } from '../lib/local-date';
import { isChannelKind, MAX_CHANNELS, parseHistory, undoDays, type ChannelKind, type ChannelPercents, type DayValue, type ImportUndo, type OwnChannel } from '../lib/own-channels';
import { kindName, kindProvider } from '../lib/direct-sales';

// Canales propios (tabla physical_stores) y sus totales por día (external_revenue con store_id; las filas sin store_id
// son facturación cargada antes de que existieran los canales).
const COLUMNS='id,name,kind,cost_percent,fee_percent,tax_percent,provider,history';
export function channelRow(row:Record<string,unknown>):OwnChannel {
  const kind=isChannelKind(row.kind)?row.kind:'otro',id=Number(row.id);
  return {id,name:String(row.name),kind,provider:row.provider?String(row.provider):`${kindProvider(kind)}_${id}`,costPercent:Number(row.cost_percent),feePercent:Number(row.fee_percent),taxPercent:row.tax_percent===null?null:Number(row.tax_percent),history:parseHistory(row.history)};
}

export async function listChannels(userId:string):Promise<OwnChannel[]> {
  const rows=await database().prepare(`SELECT ${COLUMNS} FROM physical_stores WHERE user_id=? ORDER BY id`).bind(userId).all<Record<string,unknown>>();
  return rows.results.map(channelRow);
}
export const channelById=async(userId:string,id:number)=>{
  const row=await database().prepare(`SELECT ${COLUMNS} FROM physical_stores WHERE user_id=? AND id=?`).bind(userId,id).first<Record<string,unknown>>();
  return row?channelRow(row):null;
};
export const channelByProvider=async(userId:string,provider:string)=>{
  const row=await database().prepare(`SELECT ${COLUMNS} FROM physical_stores WHERE user_id=? AND provider=?`).bind(userId,provider).first<Record<string,unknown>>();
  return row?channelRow(row):null;
};

export type ChannelInput=ChannelPercents&{name:string;kind:ChannelKind};
// El primer canal de cada tipo guarda sus ventas como 'directa_<tipo>'; los siguientes llevan su número.
export async function createChannel(userId:string,input:ChannelInput,now=new Date()):Promise<OwnChannel|'taken'|'full'> {
  const count=await database().prepare('SELECT COUNT(*) AS total FROM physical_stores WHERE user_id=?').bind(userId).first<{total:number}>();
  if(Number(count?.total||0)>=MAX_CHANNELS)return 'full';
  const stamp=now.toISOString(),provider=kindProvider(input.kind);
  const row=await database().prepare(`INSERT INTO physical_stores (user_id,name,kind,cost_percent,fee_percent,tax_percent,provider,created_at,updated_at)
    SELECT ?,?,?,?::double precision,?::double precision,NULL,CASE WHEN EXISTS(SELECT 1 FROM physical_stores WHERE user_id=? AND provider=?) OR EXISTS(SELECT 1 FROM orders WHERE user_id=? AND provider=?) THEN NULL ELSE ? END,?,?
    ON CONFLICT DO NOTHING RETURNING ${COLUMNS}`)
    .bind(userId,input.name,input.kind,input.costPercent,input.feePercent,userId,provider,userId,provider,provider,stamp,stamp).first<Record<string,unknown>>();
  if(!row)return 'taken';
  if(!row.provider)await database().prepare('UPDATE physical_stores SET provider=? WHERE user_id=? AND id=?').bind(`${provider}_${row.id}`,userId,row.id).run();
  return channelRow(row);
}
// Al cargar una venta se puede elegir un tipo de canal que todavía no existe: se crea en el momento.
export async function channelForSale(userId:string,provider:string,now=new Date()):Promise<OwnChannel|null> {
  const found=await channelByProvider(userId,provider),kind=provider.slice(8);
  if(found||!isChannelKind(kind))return found;
  const created=await createChannel(userId,{name:kindName(kind),kind,costPercent:0,feePercent:0},now);
  return typeof created==='string'?channelByProvider(userId,provider):created;
}

export async function saveChannel(userId:string,channel:OwnChannel,now=new Date()) {
  try {
    const row=await database().prepare('UPDATE physical_stores SET name=?,cost_percent=?,fee_percent=?,tax_percent=?,history=?,updated_at=? WHERE user_id=? AND id=? RETURNING id')
      .bind(channel.name,channel.costPercent,channel.feePercent,channel.taxPercent,channel.history.length?JSON.stringify(channel.history):null,now.toISOString(),userId,channel.id).first();
    return Boolean(row);
  }catch(error) {
    if((error as {code?:string})?.code==='23505')return 'taken' as const;
    throw error;
  }
}

// Todo lo que hay cargado en cada canal, para la lista.
export type ChannelBook=OwnChannel&{sales:number;days:number;first:string|null;last:string|null;repeated:Array<{date:string;sales:number;single:number;dayTotal:number}>;lastImport:{at:string;file:string;days:number}|null};
export async function channelBook(userId:string) {
  const db=database(),day=ARGENTINA_DAY_SQL('o.source_created_at');
  const [channels,days,sales,repeated,imports]=await Promise.all([
    listChannels(userId),
    db.prepare('SELECT COALESCE(store_id,0) AS id,COUNT(*) AS total,MIN(revenue_date) AS first,MAX(revenue_date) AS last FROM external_revenue WHERE user_id=? GROUP BY 1').bind(userId).all<{id:number;total:number;first:string;last:string}>(),
    db.prepare(`SELECT o.provider,COUNT(*) AS total,MIN(${day}) AS first,MAX(${day}) AS last FROM orders o WHERE o.user_id=? AND left(o.provider,8)='directa_' GROUP BY o.provider`).bind(userId).all<{provider:string;total:number;first:string;last:string}>(),
    db.prepare(`SELECT c.id,e.revenue_date AS date,COUNT(*) AS sales,SUM(o.total) AS single,MAX(e.revenue) AS day_total FROM physical_stores c JOIN external_revenue e ON e.user_id=c.user_id AND e.store_id=c.id AND e.revenue>0
      JOIN orders o ON o.user_id=c.user_id AND o.provider=c.provider AND ${day}=e.revenue_date WHERE c.user_id=? GROUP BY c.id,e.revenue_date ORDER BY e.revenue_date DESC`).bind(userId).all<{id:number;date:string;sales:number;single:number;day_total:number}>(),
    db.prepare("SELECT id,last_import::jsonb->>'at' AS at,last_import::jsonb->>'file' AS file,jsonb_array_length(last_import::jsonb->'days') AS days FROM physical_stores WHERE user_id=? AND last_import IS NOT NULL").bind(userId).all<{id:number;at:string;file:string;days:number}>(),
  ]);
  const edge=(pick:'first'|'last',...rows:Array<{first:string;last:string}|undefined>)=>rows.flatMap(row=>row?[row[pick]]:[]).sort().at(pick==='first'?0:-1)??null;
  const book:ChannelBook[]=channels.map(channel=>{
    const own=days.results.find(row=>Number(row.id)===channel.id),single=sales.results.find(row=>row.provider===channel.provider),file=imports.results.find(row=>Number(row.id)===channel.id);
    return {...channel,sales:Number(single?.total||0),days:Number(own?.total||0),first:edge('first',own,single),last:edge('last',own,single),
      repeated:repeated.results.filter(row=>Number(row.id)===channel.id).map(row=>({date:row.date,sales:Number(row.sales),single:Number(row.single),dayTotal:Number(row.day_total)})),
      lastImport:file?{at:file.at,file:file.file,days:Number(file.days)}:null};
  });
  const loose=days.results.find(row=>!Number(row.id));
  return {channels:book,unassigned:loose?{days:Number(loose.total),first:loose.first,last:loose.last}:null};
}

// Totales por día
export async function getChannelDays(userId:string,channelId:number,from:string,to:string) {
  const rows=await database().prepare('SELECT revenue_date AS date,order_count AS orders,revenue,product_cost FROM external_revenue WHERE user_id=? AND store_id=? AND revenue_date>=? AND revenue_date<=? ORDER BY revenue_date').bind(userId,channelId,from,to).all<{date:string;orders:number;revenue:number;product_cost:number|null}>();
  return rows.results.map(row=>({date:row.date,orders:Number(row.orders),revenue:Number(row.revenue),productCost:row.product_cost===null?null:Number(row.product_cost)}));
}
// Las ventas sueltas que ese canal tiene en esos días, para avisar si se está por contar lo mismo dos veces.
export async function getSingleDays(userId:string,provider:string,from:string,to:string) {
  const day=ARGENTINA_DAY_SQL('source_created_at');
  const rows=await database().prepare(`SELECT ${day} AS date,COUNT(*) AS sales,SUM(total) AS total FROM orders WHERE user_id=? AND provider=? AND ${day}>=? AND ${day}<=? GROUP BY 1`).bind(userId,provider,from,to).all<{date:string;sales:number;total:number}>();
  return rows.results.map(row=>({date:row.date,sales:Number(row.sales),total:Number(row.total)}));
}
// productCost sin definir: el que ya tenía ese día. Un día sin ventas ni importe se borra.
export type DayInput={date:string;orders:number;revenue:number;productCost?:number|null};
const KEEP=Symbol('keep');
function dayStatements(userId:string,channelId:number,days:DayInput[],stamp:string):Statement[] {
  const db=database(),empty=days.filter(day=>!day.orders&&!day.revenue),filled=days.filter(day=>day.orders||day.revenue);
  const statements:Statement[]=[];
  for(let start=0;start<empty.length;start+=500){const part=empty.slice(start,start+500);statements.push(db.prepare(`DELETE FROM external_revenue WHERE user_id=? AND store_id=? AND revenue_date IN (${part.map(()=>'?').join(',')})`).bind(userId,channelId,...part.map(day=>day.date)));}
  for(const mode of [KEEP,null] as const) {
    const list=filled.filter(day=>(day.productCost===undefined)===(mode===KEEP));
    for(let start=0;start<list.length;start+=500) {
      const part=list.slice(start,start+500);
      statements.push(db.prepare(`INSERT INTO external_revenue (user_id,store_id,revenue_date,order_count,revenue,product_cost,currency,updated_at) VALUES ${part.map(()=>"(?,?,?,?,?,?,'ARS',?)").join(',')}
        ON CONFLICT (user_id,(COALESCE(store_id,0)),revenue_date) DO UPDATE SET order_count=excluded.order_count,revenue=excluded.revenue,${mode===KEEP?'':'product_cost=excluded.product_cost,'}currency=excluded.currency,updated_at=excluded.updated_at`)
        .bind(...part.flatMap(day=>[userId,channelId,day.date,day.orders,day.revenue,day.productCost??null,stamp])));
    }
  }
  return statements;
}
export const saveChannelDays=(userId:string,channelId:number,days:DayInput[],now=new Date())=>database().batch(dayStatements(userId,channelId,days,now.toISOString()));

const daysBetween=async(userId:string,channelId:number,dates:string[])=>{
  const sorted=[...dates].sort(),rows=await getChannelDays(userId,channelId,sorted[0],sorted[sorted.length-1]);
  return new Map<string,DayValue>(rows.map(row=>[row.date,{orders:row.orders,revenue:row.revenue,cost:row.productCost}]));
};
// Una planilla reemplaza solo los días que trae. Lo que había antes queda guardado para poder deshacerla.
export async function importChannelDays(userId:string,channelId:number,file:string,days:Array<{date:string;orders:number;revenue:number;productCost:number|null}>,now=new Date()) {
  const before=await daysBetween(userId,channelId,days.map(day=>day.date)),stamp=now.toISOString();
  const undo:ImportUndo={at:stamp,file,days:days.map(day=>({date:day.date,set:{orders:day.orders,revenue:day.revenue,cost:day.productCost},before:before.get(day.date)??null}))};
  await database().batch([...dayStatements(userId,channelId,days,stamp),database().prepare('UPDATE physical_stores SET last_import=?,updated_at=? WHERE user_id=? AND id=?').bind(JSON.stringify(undo),stamp,userId,channelId)]);
}
export async function undoImport(userId:string,channelId:number,now=new Date()) {
  const row=await database().prepare('SELECT last_import FROM physical_stores WHERE user_id=? AND id=?').bind(userId,channelId).first<{last_import:string|null}>();
  if(!row?.last_import)return null;
  const undo=JSON.parse(row.last_import) as ImportUndo,back=undoDays(undo,await daysBetween(userId,channelId,undo.days.map(day=>day.date))),stamp=now.toISOString();
  await database().batch([...dayStatements(userId,channelId,back.map(({date,before})=>({date,orders:before?.orders||0,revenue:before?.revenue||0,productCost:before?.cost??null})),stamp),
    database().prepare('UPDATE physical_stores SET last_import=NULL,updated_at=? WHERE user_id=? AND id=?').bind(stamp,userId,channelId)]);
  return {undone:back.length,kept:undo.days.length-back.length};
}

// La facturación sin canal pasa a uno. Los días que ese canal ya tiene cargados no se tocan.
export async function assignLooseDays(userId:string,channelId:number,now=new Date()) {
  const moved=await database().prepare('UPDATE external_revenue e SET store_id=?,updated_at=? WHERE e.user_id=? AND e.store_id IS NULL AND NOT EXISTS (SELECT 1 FROM external_revenue x WHERE x.user_id=e.user_id AND x.store_id=? AND x.revenue_date=e.revenue_date)').bind(channelId,now.toISOString(),userId,channelId).run();
  const left=await database().prepare('SELECT COUNT(*) AS total FROM external_revenue WHERE user_id=? AND store_id IS NULL').bind(userId).first<{total:number}>();
  return {moved:moved.meta.changes,left:Number(left?.total||0)};
}
