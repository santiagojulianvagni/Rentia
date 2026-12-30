import { database } from './client';
import type { ChannelCosts } from '../lib/channel-costs';
import { dollarRule, storedRule, type StoredRule } from '../lib/cost-rules';

// Envíos, impuestos y gastos: los costos cargados por la tienda (cost_rules) y cómo se calcula cada canal.
const COLUMNS='id,category,name,match_value,calculation,amount,percentage,starts_at,ends_at,enabled,due_day,managed_by,history,amount_usd,amount_usd_at';

export async function listCostRules(userId:string):Promise<StoredRule[]> {
  const rows=await database().prepare(`SELECT ${COLUMNS} FROM cost_rules WHERE user_id=? ORDER BY category,name,id`).bind(userId).all<Record<string,unknown>>();
  return rows.results.map(storedRule);
}

export async function saveCostRule(userId:string,rule:StoredRule,now=new Date()):Promise<boolean> {
  const stamp=now.toISOString(),history=rule.history.length?JSON.stringify(rule.history):null;
  const values=[rule.category,rule.name,rule.match_value,rule.calculation,rule.amount,rule.percentage,rule.starts_at,rule.ends_at,rule.due_day??null,history,rule.amount_usd??null,rule.amount_usd_at??null];
  if(!rule.id) {
    await database().prepare('INSERT INTO cost_rules (user_id,category,name,match_value,calculation,amount,percentage,starts_at,ends_at,due_day,history,amount_usd,amount_usd_at,enabled,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)').bind(userId,...values,stamp,stamp).run();
    return true;
  }
  // Los gastos que maneja la carga guiada de impuestos se cambian desde ahí.
  const saved=await database().prepare('UPDATE cost_rules SET category=?,name=?,match_value=?,calculation=?,amount=?,percentage=?,starts_at=?,ends_at=?,due_day=?,history=?,amount_usd=?,amount_usd_at=?,updated_at=? WHERE id=? AND user_id=? AND managed_by IS NULL RETURNING id').bind(...values,stamp,rule.id,userId).first();
  return Boolean(saved);
}

export async function deleteCostRule(userId:string,id:number):Promise<boolean> {
  return Boolean(await database().prepare('DELETE FROM cost_rules WHERE user_id=? AND id=? AND managed_by IS NULL RETURNING id').bind(userId,id).first());
}

// Todo guardado en esta pantalla deja la configuración como revisada (onboarding_complete).
export async function saveChannelCosts(userId:string,costs:ChannelCosts,now=new Date()) {
  await database().prepare('INSERT INTO store_settings (user_id,channel_costs,onboarding_complete,updated_at) VALUES (?,?,1,?) ON CONFLICT(user_id) DO UPDATE SET channel_costs=excluded.channel_costs,onboarding_complete=1,updated_at=excluded.updated_at').bind(userId,JSON.stringify(costs),now.toISOString()).run();
}
export async function savePagoNubeTerms(userId:string,plan:string|null,days:number|null,now=new Date()) {
  await database().prepare('INSERT INTO store_settings (user_id,pago_nube_plan_override,pago_nube_payout_days,onboarding_complete,updated_at) VALUES (?,?,?,1,?) ON CONFLICT(user_id) DO UPDATE SET pago_nube_plan_override=excluded.pago_nube_plan_override,pago_nube_payout_days=excluded.pago_nube_payout_days,onboarding_complete=1,updated_at=excluded.updated_at').bind(userId,plan,days,now.toISOString()).run();
}
export async function confirmCosts(userId:string,now=new Date()) {
  await database().prepare('INSERT INTO store_settings (user_id,onboarding_complete,updated_at) VALUES (?,1,?) ON CONFLICT(user_id) DO UPDATE SET onboarding_complete=1,updated_at=excluded.updated_at').bind(userId,now.toISOString()).run();
}

// Gastos en dólares: de noche se actualizan con la cotización de la tienda.
export async function usersWithDollarExpenses():Promise<string[]> {
  return (await database().prepare('SELECT DISTINCT user_id FROM cost_rules WHERE amount_usd IS NOT NULL').all<{user_id:string}>()).results.map(row=>row.user_id);
}
export async function refreshDollarExpenses(userId:string,rate:number|null,today:string,now=new Date()):Promise<number> {
  if(!rate)return 0;
  let changed=0;
  for(const rule of await listCostRules(userId)) {
    const next=dollarRule(rule,rate,today);
    if(next&&await saveCostRule(userId,next,now))changed++;
  }
  return changed;
}
