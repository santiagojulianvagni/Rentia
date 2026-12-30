import { database } from './client';
import { ARGENTINA_DAY_SQL } from '../lib/local-date';
import { goalReachedOn, type DayRevenue } from '../lib/goal-history';

// Metas del mes y festejos: lo que «Mis logros» guarda. Los récords no se guardan, salen del historial de ventas.

export type GoalResult={month:string;amount:number;active:boolean;revenue:number;reachedOn:string|null};

// Facturación por día de cada mes, igual que la del Dashboard: canales conectados más los que se cargan a mano.
async function revenueByMonth(userId:string,months:string[]) {
  const out=new Map<string,DayRevenue[]>(months.map(month=>[month,[]]));
  if(!months.length)return out;
  const sorted=[...months].sort(),from=`${sorted[0]}-01`,next=new Date(`${sorted.at(-1)}-01T00:00:00Z`);next.setUTCMonth(next.getUTCMonth()+1);const to=next.toISOString().slice(0,10);
  const [orders,external]=await Promise.all([
    database().prepare(`SELECT ${ARGENTINA_DAY_SQL('source_created_at')} AS date,COALESCE(SUM(total),0) AS revenue FROM orders WHERE user_id=? AND payment_status='paid' AND status!='cancelled' AND source_created_at>=? AND source_created_at<? GROUP BY 1`)
      .bind(userId,new Date(`${from}T03:00:00Z`).toISOString(),new Date(`${to}T03:00:00Z`).toISOString()).all<{date:string;revenue:number|string}>(),
    database().prepare('SELECT revenue_date AS date,SUM(revenue) AS revenue FROM external_revenue WHERE user_id=? AND revenue_date>=? AND revenue_date<? GROUP BY 1').bind(userId,from,to).all<{date:string;revenue:number|string}>(),
  ]);
  for(const row of [...orders.results,...external.results])out.get(String(row.date).slice(0,7))?.push({date:String(row.date).slice(0,10),revenue:Number(row.revenue)});
  return out;
}

export async function listGoals(userId:string):Promise<GoalResult[]> {
  const rows=await database().prepare('SELECT month,amount,active FROM monthly_goals WHERE user_id=? ORDER BY month DESC,amount DESC LIMIT 120').bind(userId).all<{month:string;amount:number|string;active:boolean}>();
  const days=await revenueByMonth(userId,[...new Set(rows.results.map(row=>row.month))]);
  return rows.results.map(row=>{
    const list=days.get(row.month)||[],amount=Number(row.amount);
    return {month:row.month,amount,active:Boolean(row.active),revenue:list.reduce((sum,day)=>sum+day.revenue,0),reachedOn:goalReachedOn(list,amount)};
  });
}

export async function getMonthlyGoal(userId:string,month:string):Promise<number|null> {
  const row=await database().prepare('SELECT amount FROM monthly_goals WHERE user_id=? AND month=? AND active=TRUE ORDER BY set_at DESC LIMIT 1').bind(userId,month).first<{amount:number|string}>();
  return row?Number(row.amount):null;
}

// Cambia la meta del mes (null la saca). Las que ya se habían cumplido quedan como logro; las demás se borran.
export async function setMonthlyGoal(userId:string,month:string,amount:number|null) {
  const days=(await revenueByMonth(userId,[month])).get(month)||[],revenue=days.reduce((sum,day)=>sum+day.revenue,0);
  const statements=[
    database().prepare('DELETE FROM monthly_goals WHERE user_id=? AND month=? AND amount>?').bind(userId,month,revenue),
    database().prepare('UPDATE monthly_goals SET active=FALSE WHERE user_id=? AND month=?').bind(userId,month),
  ];
  if(amount!==null)statements.push(database().prepare('INSERT INTO monthly_goals (user_id,month,amount,active,set_at) VALUES (?,?,?,TRUE,?) ON CONFLICT(user_id,month,amount) DO UPDATE SET active=TRUE,set_at=excluded.set_at').bind(userId,month,amount,new Date().toISOString()));
  await database().batch(statements);
}

// Anota que Renti festeja este récord con esta persona. true: es la primera vez; false: ya lo vio en otro aparato.
export async function claimCelebration(userId:string,viewerId:string,recordId:string,now=new Date()) {
  const row=await database().prepare('INSERT INTO record_celebrations (user_id,viewer_id,record_id,seen_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING RETURNING record_id').bind(userId,viewerId,recordId,now.toISOString()).first<{record_id:string}>();
  if(row)await database().prepare('DELETE FROM record_celebrations WHERE user_id=? AND viewer_id=? AND seen_at<?').bind(userId,viewerId,new Date(now.getTime()-180*86400000).toISOString()).run();
  return Boolean(row);
}
