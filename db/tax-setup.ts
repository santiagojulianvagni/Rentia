import { database, type Statement } from './client';
import { argentinaDay, argentinaDayStart } from '../lib/local-date';
import { guidedTaxPlan, parseSavedTaxSetup, parseTaxHistory, QUICK_TAX_MAX, taxHistoryAfterChange, taxStatus, TAX_SNOOZE_DAYS, type GuidedTaxInput } from '../lib/tax-setup';

// Impuestos de la tienda: confirmar «No pago impuestos por venta», cerrar el aviso por 30 días y guardar
// la carga guiada. El % por venta se guarda en store_settings.tax_percent (el que usa lib/cost-engine.ts);
// la cuota del monotributo y el Ingresos Brutos fijo van como gastos fijos (cost_rules con managed_by).

export const TAX_RULES={
  cuota:{managedBy:'tax_setup:cuota',name:'Cuota del monotributo'},
  iibbMonthly:{managedBy:'tax_setup:iibb_monthly',name:'Ingresos Brutos (fijo por mes)'},
} as const;
type RuleKey=keyof typeof TAX_RULES;
type ManagedRule={id:number;managed_by:string;amount:number;starts_at:string|null;ends_at:string|null};

const DAY=24*60*60*1000;
const yesterdayOf=(today:string)=>new Date(Date.parse(`${today}T12:00:00Z`)-DAY).toISOString().slice(0,10);

async function activeManagedRules(userId:string,today:string) {
  const rows=await database().prepare("SELECT id,managed_by,amount,starts_at,ends_at FROM cost_rules WHERE user_id=? AND managed_by LIKE 'tax_setup:%' AND enabled=1 AND (ends_at IS NULL OR ends_at>=?) ORDER BY id")
    .bind(userId,today).all<ManagedRule>();
  return rows.results.map(row=>({...row,id:Number(row.id),amount:Number(row.amount||0)}));
}

export async function getTaxSettings(userId:string,now=new Date()) {
  const today=argentinaDay(now.toISOString());
  const [settings,account,arca,rules]=await Promise.all([
    database().prepare('SELECT tax_percent,tax_zero_confirmed_at,tax_history,tax_setup,tax_notice_snoozed_until FROM store_settings WHERE user_id=?').bind(userId).first<Record<string,unknown>>(),
    database().prepare('SELECT tax_condition,cuit FROM accounts WHERE user_id=?').bind(userId).first<{tax_condition:string|null;cuit:string|null}>(),
    database().prepare('SELECT iva_condition FROM arca_settings WHERE user_id=?').bind(userId).first<{iva_condition:string|null}>(),
    activeManagedRules(userId,today),
  ]);
  const percent=Math.max(0,Number(settings?.tax_percent||0)),confirmedAt=settings?.tax_zero_confirmed_at?String(settings.tax_zero_confirmed_at):null;
  const fixed=(key:RuleKey)=>rules.filter(rule=>rule.managed_by===TAX_RULES[key].managedBy).reduce((sum,rule)=>sum+rule.amount,0);
  return {
    percent,status:taxStatus(percent,confirmedAt),confirmedAt,
    snoozedUntil:settings?.tax_notice_snoozed_until?String(settings.tax_notice_snoozed_until):null,
    history:parseTaxHistory(settings?.tax_history),setup:parseSavedTaxSetup(settings?.tax_setup),
    // Para «No sé»: lo que ya dijo ARCA (facturador) o lo que la tienda eligió al registrarse.
    arcaCondition:arca?.iva_condition||null,profileCondition:account?.tax_condition||null,cuit:account?.cuit||null,
    fixedNow:{cuota:fixed('cuota'),iibbMonthly:fixed('iibbMonthly')},
  };
}

// «No pago impuestos por venta»: solo con el % en 0 (si hay un % cargado, ya está confirmado).
export async function confirmZeroTaxes(userId:string,now=new Date()) {
  const stamp=now.toISOString();
  const row=await database().prepare('UPDATE store_settings SET tax_zero_confirmed_at=?,tax_notice_snoozed_until=NULL,updated_at=? WHERE user_id=? AND tax_percent=0 RETURNING user_id').bind(stamp,stamp,userId).first();
  return Boolean(row);
}

// «Volver a ver el aviso»: se borra la confirmación (el % no cambia).
export async function resetTaxConfirmation(userId:string,now=new Date()) {
  const row=await database().prepare('UPDATE store_settings SET tax_zero_confirmed_at=NULL,tax_notice_snoozed_until=NULL,updated_at=? WHERE user_id=? RETURNING user_id').bind(now.toISOString(),userId).first();
  return Boolean(row);
}

export async function snoozeTaxNotice(userId:string,now=new Date()) {
  const until=new Date(now.getTime()+TAX_SNOOZE_DAYS*DAY).toISOString();
  const row=await database().prepare('UPDATE store_settings SET tax_notice_snoozed_until=?,updated_at=? WHERE user_id=? RETURNING user_id').bind(until,now.toISOString(),userId).first();
  return row?until:null;
}

// «Guardar 3,5 % como mi impuesto» (aviso del Dashboard): el % que escribió la tienda, a todo el historial.
// Solo con el % en 0: si ya hay uno cargado (otra pestaña, Configuración o la carga guiada), no se pisa.
// Los gastos fijos de la carga guiada y sus respuestas guardadas quedan como estaban.
export async function saveQuickTaxPercent(userId:string,percent:number,now=new Date()):Promise<{percent:number}|'settings_required'|'taxes_not_zero'> {
  const value=Math.round(Math.min(QUICK_TAX_MAX,Math.max(0,percent))*10000)/10000,stamp=now.toISOString();
  const row=await database().prepare('UPDATE store_settings SET tax_percent=?,tax_history=NULL,tax_zero_confirmed_at=?,tax_notice_snoozed_until=NULL,updated_at=? WHERE user_id=? AND tax_percent=0 RETURNING user_id')
    .bind(value,stamp,stamp,userId).first();
  if(row)return {percent:value};
  const exists=await database().prepare('SELECT user_id FROM store_settings WHERE user_id=?').bind(userId).first();
  return exists?'taxes_not_zero':'settings_required';
}

// «Ya sé mi porcentaje»: el % por venta que escribió la tienda, desde un día o desde siempre. 0 es «no pago impuestos por
// venta». Los gastos fijos de la carga guiada (la cuota del monotributo) no cambian.
export async function savePercentTaxes(userId:string,percent:number,from:string|null,now=new Date()) {
  const stamp=now.toISOString(),value=Math.round(percent*10000)/10000;
  await ensureSettings(userId,stamp);
  const current=await database().prepare('SELECT tax_percent,tax_history FROM store_settings WHERE user_id=?').bind(userId).first<{tax_percent:number;tax_history:string|null}>();
  const history=from?taxHistoryAfterChange(parseTaxHistory(current?.tax_history),Number(current?.tax_percent||0),value,argentinaDayStart(from)):[];
  await database().prepare('UPDATE store_settings SET tax_percent=?,tax_history=?,tax_zero_confirmed_at=?,tax_notice_snoozed_until=NULL,updated_at=? WHERE user_id=?').bind(value,history.length?JSON.stringify(history):null,stamp,stamp,userId).run();
  return {percent:value,history};
}

// Una tienda nueva todavía no tiene su renglón de configuración: guardar los impuestos lo crea.
const ensureSettings=(userId:string,stamp:string)=>database().prepare('INSERT INTO store_settings (user_id,updated_at) VALUES (?,?) ON CONFLICT(user_id) DO NOTHING').bind(userId,stamp).run();

// Carga guiada. «A todo mi historial»: el % vale para todas las ventas y los gastos fijos desde siempre.
// «Solo desde hoy»: las ventas anteriores a hoy (hora de Argentina) mantienen su % y los gastos fijos
// anteriores terminan ayer. Todo se guarda junto o nada.
export async function saveGuidedTaxes(userId:string,input:GuidedTaxInput&{since:'todo'|'hoy'},now=new Date()) {
  await ensureSettings(userId,now.toISOString());
  const current=await database().prepare('SELECT tax_percent,tax_history FROM store_settings WHERE user_id=?').bind(userId).first<{tax_percent:number;tax_history:string|null}>();
  const stamp=now.toISOString(),today=argentinaDay(stamp),yesterday=yesterdayOf(today);
  const plan=guidedTaxPlan(input);
  const history=input.since==='todo'?[]:taxHistoryAfterChange(parseTaxHistory(current?.tax_history),Number(current?.tax_percent||0),plan.perSalePercent,argentinaDayStart(today));
  const setup=JSON.stringify({regime:input.regime,province:input.province,iibbRate:input.iibbRate,convenio:input.convenio,bank:input.bank,iibbIncluded:input.iibbIncluded,cuota:plan.cuota||input.cuota,iibbMonthly:plan.iibbMonthly||input.iibbMonthly,since:input.since,savedAt:stamp});
  const db=database(),statements:Statement[]=[
    db.prepare('UPDATE store_settings SET tax_percent=?,tax_history=?,tax_setup=?,tax_zero_confirmed_at=?,tax_notice_snoozed_until=NULL,updated_at=? WHERE user_id=?')
      .bind(plan.perSalePercent,history.length?JSON.stringify(history):null,setup,stamp,stamp,userId),
  ];
  const active=await activeManagedRules(userId,today);
  for(const key of Object.keys(TAX_RULES) as RuleKey[]) {
    const {managedBy,name}=TAX_RULES[key],amount=plan[key];
    const insert=(startsAt:string|null)=>db.prepare("INSERT INTO cost_rules (user_id,category,name,match_value,calculation,amount,percentage,starts_at,ends_at,enabled,due_day,managed_by,created_at,updated_at) VALUES (?,'additional',?,NULL,'fixed_monthly',?,0,?,NULL,1,NULL,?,?,?)")
      .bind(userId,name,amount,startsAt,managedBy,stamp,stamp);
    if(input.since==='todo') {
      // Recalcula todo: los gastos que había creado la carga guiada se reemplazan por uno desde siempre.
      statements.push(db.prepare('DELETE FROM cost_rules WHERE user_id=? AND managed_by=?').bind(userId,managedBy));
      if(amount>0)statements.push(insert(null));
      continue;
    }
    const mine=active.filter(rule=>rule.managed_by===managedBy);
    if(amount>0&&mine.length===1&&mine[0].amount===amount)continue;
    for(const rule of mine) {
      // Si empezó hoy no hay nada que conservar; si no, termina ayer y los meses anteriores quedan igual.
      if(rule.starts_at&&rule.starts_at>=today)statements.push(db.prepare('DELETE FROM cost_rules WHERE id=? AND user_id=?').bind(rule.id,userId));
      else statements.push(db.prepare('UPDATE cost_rules SET ends_at=?,updated_at=? WHERE id=? AND user_id=?').bind(yesterday,stamp,rule.id,userId));
    }
    if(amount>0)statements.push(insert(today));
  }
  await db.batch(statements);
  return {percent:plan.perSalePercent,history,cuota:plan.cuota,iibbMonthly:plan.iibbMonthly};
}
