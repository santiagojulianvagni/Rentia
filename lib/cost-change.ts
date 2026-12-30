import { changeHistory, channelCostEntry, type ChannelCost, type OwnChannel } from './channel-costs';
import { changedRule, type RuleValues, type StoredRule } from './cost-rules';
import type { CostSettings } from './cost-engine';

// Un cambio en «Envíos, impuestos y gastos». Se aplica en memoria: la misma cuenta sirve para mostrar cuánto cambia la
// ganancia antes de guardar y para guardarlo. «from» es el primer día en que vale (sin eso, vale desde siempre).
export type CostChange=
  |{kind:'channel';provider:OwnChannel;from:string|null}&ChannelCost
  |{kind:'rule';id:number|null;from:string|null;values:RuleValues}
  |{kind:'tax';percent:number;from:string|null}
  |{kind:'remove';id:number};
export type CostState={settings:CostSettings;rules:StoredRule[]};

export function applyCostChange(state:CostState,change:CostChange):CostState {
  if(change.kind==='remove')return {...state,rules:state.rules.filter(rule=>rule.id!==change.id)};
  // Solo para ver el resultado: el corte de «desde» lo guarda db/tax-setup.ts.
  if(change.kind==='tax')return {...state,settings:{...state.settings,tax_percent:change.percent,tax_history:change.from?state.settings.tax_history:[]}};
  if(change.kind==='rule') {
    if(change.id===null)return {...state,rules:[...state.rules,changedRule(null,change.values,change.from)]};
    return {...state,rules:state.rules.map(rule=>rule.id===change.id?changedRule(rule,change.values,change.from):rule)};
  }
  const {provider,from,shipping,amount,percent}=change,{history,...current}=channelCostEntry(state.settings,provider),next:ChannelCost={shipping,amount,percent};
  return {...state,settings:{...state.settings,channel_costs:{...state.settings.channel_costs,[provider]:{...next,history:changeHistory(current,history,next,from)}}}};
}
