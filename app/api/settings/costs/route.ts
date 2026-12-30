import { z } from 'zod';
import { getAccount } from '../../../../db/database';
import { confirmCosts, deleteCostRule, listCostRules, saveChannelCosts, saveCostRule, savePagoNubeTerms } from '../../../../db/store-costs';
import { savePercentTaxes } from '../../../../db/tax-setup';
import { OWN_CHANNELS } from '../../../../lib/channel-costs';
import type { CostChange } from '../../../../lib/cost-change';
import { QUICK_TAX_MAX } from '../../../../lib/tax-setup';
import { argentinaDay } from '../../../../lib/local-date';
import { HttpError, route, validate } from '../../../../server/http/route';
import { importRates } from '../../../../server/import-rates';
import { changeStoreCosts, costImpact, storeCosts } from '../../../../server/store-costs';

// Envíos, impuestos y gastos. GET: de dónde sale cada costo y lo que hay cargado. POST: un cambio; con preview:true
// solo dice cuánto cambiaría la ganancia de los últimos 30 días.
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>!Number.isNaN(Date.parse(`${value}T12:00:00Z`))).nullable();
const amount=z.number().min(0).max(1_000_000_000),percent=z.number().min(0).max(100);
const ChannelBody=z.object({kind:z.literal('channel'),provider:z.enum(OWN_CHANNELS),shipping:z.enum(['auto','fixed','none','always']),amount,percent,from:day});
const RuleBody=z.object({
  kind:z.literal('rule'),id:z.number().int().positive().nullable(),category:z.enum(['commission','additional']),name:z.string().trim().min(1).max(80),
  // En una comisión, el medio de pago; en un costo por venta, el canal en el que se suma (o ninguno: en todos).
  match:z.string().trim().max(80).nullable(),calculation:z.enum(['hybrid','fixed_monthly','percentage_revenue','per_order']),
  amount,usd:z.number().positive().max(10_000_000).nullable(),percentage:percent,startsAt:day,endsAt:day,dueDay:z.number().int().min(1).max(31).nullable(),from:day,
});
const TaxBody=z.object({kind:z.literal('tax'),percent:z.number().min(0).max(QUICK_TAX_MAX),from:day});
const RemoveBody=z.object({kind:z.literal('remove'),id:z.number().int().positive()});
const NubeBody=z.object({plan:z.enum(['inicial','esencial','impulso','escala']).nullable(),days:z.union([z.literal(1),z.literal(7),z.literal(14)]).nullable()});

async function readChange(userId:string,body:Record<string,unknown>):Promise<CostChange> {
  const change=validate(z.discriminatedUnion('kind',[ChannelBody,RuleBody,TaxBody,RemoveBody]),body,'invalid_change'),today=argentinaDay(new Date().toISOString());
  if(change.kind==='channel') {
    if(change.from&&change.from>today)throw new HttpError(400,'future_date');
    if(['fixed','always'].includes(change.shipping)&&!change.amount)throw new HttpError(400,'amount_required');
    return {...change,amount:['fixed','always'].includes(change.shipping)?change.amount:0};
  }
  if(change.kind==='tax') {
    if(change.from&&change.from>today)throw new HttpError(400,'future_date');
    return change;
  }
  const rules=await listCostRules(userId);
  if(change.kind==='remove') {
    if(!rules.some(rule=>rule.id===change.id&&!rule.managed_by))throw new HttpError(404,'not_found');
    return change;
  }
  const {id,from,category,name,match,calculation,usd,startsAt,endsAt,dueDay}=change,commission=category==='commission',monthly=calculation==='fixed_monthly';
  if(commission!==(calculation==='hybrid')||commission&&!match)throw new HttpError(400,'invalid_change');
  if(startsAt&&endsAt&&startsAt>endsAt)throw new HttpError(400,'invalid_dates');
  if(id!==null&&!rules.some(rule=>rule.id===id&&!rule.managed_by&&rule.category===category))throw new HttpError(404,'not_found');
  if(commission&&rules.some(rule=>rule.id!==id&&rule.category==='commission'&&!rule.ends_at&&rule.match_value?.toLowerCase()===match!.toLowerCase()))throw new HttpError(409,'duplicate');
  const uses={amount:calculation!=='percentage_revenue',percentage:commission||calculation==='percentage_revenue'},dollars=monthly&&usd?usd:null;
  if(dollars&&[from,startsAt].some(date=>date&&date>today))throw new HttpError(400,'future_dollars');
  const rate=dollars?(await importRates(userId)).today:null;
  if(dollars&&!rate)throw new HttpError(503,'rate_unavailable');
  const values={category,name,match_value:match,calculation,amount:dollars?Math.round(dollars*rate!*100)/100:uses.amount?change.amount:0,percentage:uses.percentage?change.percentage:0,starts_at:startsAt,ends_at:endsAt,due_day:monthly?dueDay:null,amount_usd:dollars,amount_usd_at:dollars?today:null};
  // Una comisión de 0 sí tiene sentido (ese medio no cobra nada); un gasto de 0, no.
  if(!commission&&!values.amount&&!values.percentage)throw new HttpError(400,'amount_required');
  return {kind:'rule',id,from,values};
}

export const GET=route({headers:{'cache-control':'private, no-store'}},async({user,url})=>storeCosts(user.id,url));

export const POST=route({access:'manager',body:z.object({kind:z.string()}).loose(),invalidBody:'invalid_change'},async({user,body})=>{
  if(!await getAccount(user.id))throw new HttpError(409,'account_required');
  if(body.kind==='confirm'){await confirmCosts(user.id);return {ok:true};}
  if(body.kind==='pago_nube'){const terms=validate(NubeBody,body,'invalid_change');await savePagoNubeTerms(user.id,terms.plan,terms.days);return {ok:true};}
  const change=await readChange(user.id,body);
  // La vista previa cuenta el cambio como si hubiera valido los 30 días: así se ve cuánto pesa aunque empiece hoy.
  if(body.preview===true)return costImpact(user.id,change.kind==='remove'?change:change.kind==='rule'&&change.id===null?{...change,from:null,values:{...change.values,starts_at:null,ends_at:null}}:{...change,from:null});
  if(change.kind==='tax')return {ok:true,percent:(await savePercentTaxes(user.id,change.percent,change.from)).percent};
  if(change.kind==='remove'){if(!await deleteCostRule(user.id,change.id))throw new HttpError(404,'not_found');return {ok:true};}
  const next=await changeStoreCosts(user.id,change);
  if(change.kind==='channel')await saveChannelCosts(user.id,next.settings.channel_costs||{});
  else {
    const rule=change.id===null?next.rules.at(-1)!:next.rules.find(item=>item.id===change.id)!;
    if(!await saveCostRule(user.id,rule))throw new HttpError(404,'not_found');
  }
  return {ok:true};
});
