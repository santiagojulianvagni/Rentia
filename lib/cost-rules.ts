import { changeHistory } from './channel-costs';
import type { CostRule } from './cost-engine';

// Los costos que carga la tienda (cost_rules): la comisión de un medio de pago, un costo por cada venta (caja, bolsa,
// etiqueta) o un gasto del mes. Cada uno guarda sus montos anteriores; para calcular se abre en tramos con fechas, así
// el resto de Rentia no necesita saber que un gasto cambió.
export type RulePeriod={until:string;amount:number;percentage:number};
export type StoredRule=CostRule&{due_day?:number|null;managed_by?:string|null;amount_usd?:number|null;amount_usd_at?:string|null;history:RulePeriod[]};

const DAY=86_400_000;
export const addDays=(day:string,count:number)=>new Date(Date.parse(`${day}T12:00:00Z`)+count*DAY).toISOString().slice(0,10);

export function parseRulePeriods(value:unknown):RulePeriod[] {
  let raw=value;
  if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{return [];}}
  if(!Array.isArray(raw))return [];
  return raw.flatMap(row=>{
    const until=String(row?.until||''),amount=Number(row?.amount),percentage=Number(row?.percentage);
    return /^\d{4}-\d{2}-\d{2}$/.test(until)&&Number.isFinite(amount)&&amount>=0&&Number.isFinite(percentage)&&percentage>=0?[{until,amount,percentage}]:[];
  }).sort((a,b)=>a.until.localeCompare(b.until));
}

export function storedRule(row:Record<string,unknown>):StoredRule {
  const text=(value:unknown)=>value===null||value===undefined||value===''?null:String(value);
  return {id:Number(row.id),category:row.category==='commission'?'commission':'additional',name:String(row.name),match_value:text(row.match_value),calculation:row.calculation as CostRule['calculation'],
    amount:Number(row.amount||0),percentage:Number(row.percentage||0),starts_at:text(row.starts_at),ends_at:text(row.ends_at),enabled:Number(row.enabled),due_day:row.due_day===null||row.due_day===undefined?null:Number(row.due_day),
    managed_by:text(row.managed_by),amount_usd:row.amount_usd===null||row.amount_usd===undefined?null:Number(row.amount_usd),amount_usd_at:text(row.amount_usd_at),history:parseRulePeriods(row.history)};
}

// Un costo con cambios, en tramos: cada uno con su monto y sus fechas.
export function ruleSegments(rule:StoredRule):CostRule[] {
  const {history,...rest}=rule;
  if(!history.length)return [rest];
  const segments:CostRule[]=[];
  let from=rule.starts_at;
  for(const period of history) {
    if(from&&period.until<=from)continue;
    segments.push({...rest,amount:period.amount,percentage:period.percentage,starts_at:from,ends_at:addDays(period.until,-1)});
    from=period.until;
  }
  segments.push({...rest,starts_at:from});
  return segments.flatMap(segment=>rule.ends_at&&segment.starts_at&&segment.starts_at>rule.ends_at?[]:[rule.ends_at&&(!segment.ends_at||segment.ends_at>rule.ends_at)?{...segment,ends_at:rule.ends_at}:segment]);
}

export type RuleValues=Pick<StoredRule,'category'|'name'|'match_value'|'calculation'|'amount'|'percentage'|'starts_at'|'ends_at'>&{due_day:number|null;amount_usd:number|null;amount_usd_at:string|null};
// Guardar un costo: uno nuevo queda como se cargó; en uno que ya existía, «from» dice desde cuándo vale el monto nuevo.
export function changedRule(current:StoredRule|null,values:RuleValues,from:string|null,id=0):StoredRule {
  if(!current)return {...values,id,enabled:1,managed_by:null,history:[]};
  const value=(row:{amount:number;percentage:number})=>({amount:row.amount,percentage:row.percentage}),same=current.amount===values.amount&&current.percentage===values.percentage;
  return {...current,...values,history:same?current.history:changeHistory(value(current),current.history,value(values),from)};
}

export const DOLLAR_MOVE=.01;
const cents=(value:number)=>Math.round(value*100)/100;
// Un gasto en dólares cuando cambia la cotización. Los meses que ya cerraron quedan con lo que valían.
export function dollarRule(rule:StoredRule,rate:number,today:string):StoredRule|null {
  if(!rule.amount_usd||!(rate>0))return null;
  const amount=cents(rule.amount_usd*rate);
  if(rule.amount>0&&Math.abs(amount/rule.amount-1)<DOLLAR_MOVE)return null;
  const month=`${today.slice(0,7)}-01`,moved=Boolean(rule.amount_usd_at&&rule.amount_usd_at<month);
  return {...rule,amount,amount_usd_at:today,history:moved?changeHistory({amount:rule.amount,percentage:rule.percentage},rule.history,{amount,percentage:rule.percentage},month):rule.history};
}

// Cuánto suma hoy por mes un gasto del mes (0 si todavía no empezó o ya terminó).
export const activeOn=(rule:{starts_at:string|null;ends_at:string|null;enabled:number},day:string)=>Boolean(rule.enabled)&&(!rule.starts_at||rule.starts_at<=day)&&(!rule.ends_at||rule.ends_at>=day);
