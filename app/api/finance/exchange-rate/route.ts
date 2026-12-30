import { z } from 'zod';
import { getAccount, getExchangeRateSettings, listCashAccounts, listImports, saveExchangeRateSettings } from '../../../../db/database';
import { refreshDollarCosts } from '../../../../db/product-costs';
import { refreshDollarExpenses } from '../../../../db/store-costs';
import { argentinaDay } from '../../../../lib/local-date';
import { route } from '../../../../server/http/route';
import { field } from '../../../../server/http/fields';
import { adjustedRate, defaultRateSettings, trustedRate } from '../../../../lib/exchange-rates';
import { pendingDollars } from '../../../../lib/dollar-use';
import { storeRates } from '../../../../server/store-rate';

const RateBody=z.object({
  rateType:z.enum(['official','blue','mep','card','ccl','wholesale','crypto','manual']),
  baseRate:z.coerce.number().min(0),
  adjustmentPercent:field(value=>Number(value||0)).pipe(z.number().gt(-100).max(500)),
}).refine(body=>body.rateType!=='manual'||body.baseRate>0,{path:['baseRate']});

export const GET=route({},async({user})=>{
  try {
    const [settings,live,imports,accounts,account]=await Promise.all([getExchangeRateSettings(user.id),storeRates(user.id),listImports(user.id),listCashAccounts(user.id),getAccount(user.id)]);
    return Response.json({settings:settings||defaultRateSettings,live,currency:account?.currency||'ARS',pending:pendingDollars(imports,accounts)},{headers:{'cache-control':'private, no-store'}});
  }catch(error){
    console.error('Exchange settings unavailable',error);
    return Response.json({error:'rates_unavailable'},{status:503});
  }
});

export const PUT=route({access:'manager',body:RateBody,invalidBody:'invalid_data'},async({user,body})=>{
  const {rateType,baseRate,adjustmentPercent}=body;
  await saveExchangeRateSettings(user.id,{rateType,baseRate,adjustmentPercent});
  // Los costos y los gastos del mes cargados en dólares pasan a este dólar. Si falla, lo hace la tarea de la noche.
  try {
    const rate=trustedRate(await storeRates(user.id));
    await refreshDollarCosts(user.id,rate);
    await refreshDollarExpenses(user.id,rate,argentinaDay(new Date().toISOString()));
  }catch(error){console.error('Dollar costs',error);}
  return {ok:true,effectiveRate:adjustedRate(baseRate,adjustmentPercent)};
});
