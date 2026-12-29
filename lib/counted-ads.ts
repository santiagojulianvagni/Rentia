import { conversionFactor, convertDaily, periodFactors, type RatePoint, type UsdRateKind } from './ad-currency';

// Publicidad que se descuenta de la ganancia, siempre en la moneda de la tienda: suma todas las cuentas
// que cuenta la tienda y pasa las que están en otra moneda con el dólar de cada día.
type Account={external_account_id:string;name:string;currency:string};
type Daily={account:string;date:string;spend:number;value:number;purchases?:number};
type Campaign={account:string;external_campaign_id:string;name:string;status:string|null;effective_status:string|null;daily_budget:number;adset_daily_budget:number;spend:number;purchases:number;purchase_value:number};

export type CountedAccount={id:string;name:string;currency:string;rawSpend:number;spend:number;missingDays:number;converted:boolean};
export type CountedAds={spend:number;value:number;purchases:number;daily:Array<{date:string;spend:number;value:number}>;campaigns:Campaign[];accounts:CountedAccount[];converted:boolean;missingDays:number};

export function countAccountsAds(input:{accounts:Account[];daily:Daily[];campaigns?:Campaign[];storeCurrency:string;points:RatePoint[];kind:UsdRateKind;today:string}):CountedAds {
  const store=String(input.storeCurrency||'ARS').toUpperCase();
  const days=new Map<string,{date:string;spend:number;value:number}>();
  const out:CountedAds={spend:0,value:0,purchases:0,daily:[],campaigns:[],accounts:[],converted:false,missingDays:0};
  const missing=new Set<string>();
  for(const account of input.accounts){
    const rows=input.daily.filter(row=>row.account===account.external_account_id);
    const converted=convertDaily(rows,account.currency,store,input.points,input.kind);
    const foreign=String(account.currency||'').toUpperCase()!==store;
    for(const row of converted.daily){const day=days.get(row.date)||{date:row.date,spend:0,value:0};day.spend+=row.spend;day.value+=row.value;days.set(row.date,day);}
    for(const day of converted.missingDays)missing.add(day);
    out.spend+=converted.spend;out.value+=converted.value;out.purchases+=rows.reduce((sum,row)=>sum+Number(row.purchases||0),0);
    out.converted||=foreign&&converted.spend>0;
    out.accounts.push({id:account.external_account_id,name:account.name,currency:account.currency,rawSpend:converted.rawSpend,spend:converted.spend,missingDays:converted.missingDays.length,converted:foreign});
    const latest=conversionFactor(account.currency,store,input.today,input.points,input.kind);
    const factors=periodFactors(converted,latest);
    for(const campaign of input.campaigns||[]){
      if(campaign.account!==account.external_account_id)continue;
      // Sin cotización para la cuenta, la campaña no se puede pasar a la moneda de la tienda: no se muestra.
      if(factors.spend===null||(campaign.spend>0&&converted.rawSpend>0&&converted.spend===0))continue;
      const budget=latest??factors.spend;
      out.campaigns.push({...campaign,spend:campaign.spend*factors.spend,purchase_value:campaign.purchase_value*(factors.value??factors.spend),daily_budget:campaign.daily_budget*budget,adset_daily_budget:campaign.adset_daily_budget*budget});
    }
  }
  out.daily=[...days.values()].sort((a,b)=>a.date.localeCompare(b.date));
  out.campaigns.sort((a,b)=>b.spend-a.spend||a.name.localeCompare(b.name));
  out.missingDays=missing.size;
  return out;
}

// TikTok y Google: una sola cuenta (la elegida). Devuelve el gasto en la moneda de la tienda y los factores
// para pasar sus campañas (con el dólar promedio del período, así suman exactamente el total).
export function countPlatformAds(input:{currency:string|null|undefined;daily:Array<{date:string;spend:number;value?:number}>;storeCurrency:string;points:RatePoint[];kind:UsdRateKind;today:string}) {
  const store=String(input.storeCurrency||'ARS').toUpperCase(),currency=String(input.currency||'').toUpperCase();
  const converted=convertDaily(input.daily,currency,store,input.points,input.kind);
  const factors=periodFactors(converted,conversionFactor(currency,store,input.today,input.points,input.kind));
  return {spend:converted.spend,value:converted.value,daily:converted.daily,missingDays:converted.missingDays.length,converted:Boolean(currency)&&currency!==store&&converted.spend>0,factors};
}

// Una cuenta publicitaria de Meta en Integraciones. hasSpend: si Meta dice que alguna vez gastó (null = no lo informó).
export type MetaAccountRow={external_account_id:string;name:string;currency:string;selected:boolean;included:boolean;hasSpend?:boolean|null;recentSpend:number;firstSpend:string|null;lastSpend:string|null};
// main: las que se suman y las que alguna vez tuvieron gasto. rest: las que no hace falta mirar.
export function metaAccountGroups(accounts:MetaAccountRow[]) {
  const shown=(account:MetaAccountRow)=>account.selected||account.included||Boolean(account.firstSpend)||account.hasSpend===true;
  const order=(account:MetaAccountRow)=>account.selected?0:account.included?1:2;
  return {main:accounts.filter(shown).sort((a,b)=>order(a)-order(b)||b.recentSpend-a.recentSpend||a.name.localeCompare(b.name)),rest:accounts.filter(account=>!shown(account))};
}

// Cómo describir el gasto de una cuenta según su último día con gasto: activa (hasta 2 días), «último gasto
// hace N días» (hasta 35) o vieja («con gasto hasta {mes}»).
export function spendRecency(firstSpend:string|null,lastSpend:string|null,today:string):{kind:'none'}|{kind:'active';since:string}|{kind:'recent';days:number}|{kind:'old';until:string} {
  if(!firstSpend||!lastSpend)return {kind:'none'};
  const days=Math.round((Date.parse(`${today}T12:00:00Z`)-Date.parse(`${lastSpend}T12:00:00Z`))/86400000);
  if(days<=2)return {kind:'active',since:firstSpend};
  if(days<=35)return {kind:'recent',days};
  return {kind:'old',until:lastSpend};
}
