import {adsUsersForReconciliation} from '../db/connections';
import {getStoreUsersForReconciliation} from '../db/database';
import {refreshDollarCosts,usersWithDollarCosts} from '../db/product-costs';
import {refreshDollarExpenses,usersWithDollarExpenses} from '../db/store-costs';
import {trustedRate} from '../lib/exchange-rates';
import {argentinaDay} from '../lib/local-date';
import {meliChargesUsers} from '../db/meli-billing';
import {meliUsersForReconciliation} from '../db/mercadolibre';
import {mercadoLibreConfigured} from '../lib/mercadolibre';
import {reconcileMercadoLibre} from '../lib/mercadolibre-sync';
import {googleAdsConfigured,syncGoogleAds} from '../lib/google-ads';
import {meliAdsUsersForReconciliation,syncMeliAds} from '../lib/meli-ads';
import {syncMeliCharges} from '../lib/meli-billing-sync';
import {syncMetaAds} from '../lib/meta';
import {reconcileShopify,shopifyConfigured} from '../lib/shopify';
import {reconcileTiendanube} from '../lib/tiendanube';
import {syncTiktokAds,tiktokConfigured} from '../lib/tiktok';
import {runStoreQueue,type StoreJob,type StoreOutcome} from '../lib/store-queue';
import {storeRates} from './store-rate';

// Actualización de todas las tiendas durante la noche. vercel.json llama varias veces por noche a
// /api/cron/stores: cada tanda sigue con las tiendas que la anterior no llegó a hacer.
// Una tienda actualizada en las últimas 6 horas no se repite (las tandas entran en 5 horas).
const FRESH_MS=6*60*60*1000;
const PER_CHANNEL=500;

async function pendingStores(requestUrl:string,now:number) {
  const stale=new Date(now-FRESH_MS).toISOString(),meli=mercadoLibreConfigured();
  const [tiendanube,shopify,mercadolibre,ads,charges,meta,tiktok,google,dollar]=await Promise.all([
    getStoreUsersForReconciliation('tiendanube',stale,PER_CHANNEL),
    shopifyConfigured()?getStoreUsersForReconciliation('shopify',stale,PER_CHANNEL):[],
    meli?meliUsersForReconciliation(stale,PER_CHANNEL):[],
    meli?meliAdsUsersForReconciliation(PER_CHANNEL,FRESH_MS):[],
    meli?meliChargesUsers(stale,PER_CHANNEL,now):[],
    adsUsersForReconciliation('meta',stale,PER_CHANNEL),
    tiktokConfigured()?adsUsersForReconciliation('tiktok',stale,PER_CHANNEL):[],
    googleAdsConfigured()?adsUsersForReconciliation('google_ads',stale,PER_CHANNEL):[],
    Promise.all([usersWithDollarCosts(),usersWithDollarExpenses()]).then(lists=>[...new Set(lists.flat())]),
  ]);
  const jobs=(channel:string,users:string[],run:(userId:string)=>Promise<StoreOutcome>):StoreJob[]=>users.map(userId=>({channel,userId,run:()=>run(userId)}));
  const outcome=(pending:boolean,wait:boolean):StoreOutcome=>!pending?'done':wait?'later':'more';
  return [
    jobs('tiendanube',tiendanube,async userId=>{const result=await reconcileTiendanube(userId,requestUrl,'scheduled');return outcome(result.pending,result.skipped);}),
    jobs('shopify',shopify,async userId=>{const result=await reconcileShopify(userId,requestUrl,'scheduled');return outcome(result.pending,result.skipped);}),
    // Los avisos de despacho no salen de madrugada: los manda la tarea de la mañana.
    jobs('mercadolibre',mercadolibre,async userId=>{const result=await reconcileMercadoLibre(userId,false,{notices:false});return outcome(Boolean(result.pending),result.busy||Boolean('retryAt' in result&&result.retryAt));}),
    jobs('mercadolibre_ads',ads,async userId=>{const result=await syncMeliAds(userId);return outcome(!result.done,Boolean('retryAfter' in result&&result.retryAfter));}),
    // La factura de Mercado Libre: la recalcula una vez por día.
    jobs('mercadolibre_charges',charges,async userId=>{const result=await syncMeliCharges(userId),wait=result.retryAt-Date.now();return result.pending&&!result.error&&wait>0&&wait<=90_000?result.retryAt:outcome(result.pending,wait>0);}),
    // El gasto en anuncios también se lee de noche: si no, quien no abre Rentia vería su ganancia de más.
    jobs('meta',meta,async userId=>{await syncMetaAds(userId);return 'done';}),
    jobs('tiktok',tiktok,async userId=>{await syncTiktokAds(userId);return 'done';}),
    jobs('google_ads',google,async userId=>{await syncGoogleAds(userId);return 'done';}),
    // Los costos cargados en dólares siguen al dólar de la tienda.
    jobs('dollar_costs',dollar,async userId=>{const rate=trustedRate(await storeRates(userId));await refreshDollarCosts(userId,rate);await refreshDollarExpenses(userId,rate,argentinaDay(new Date(now).toISOString()));return 'done';}),
  ];
}

export async function updateStores(requestUrl:string,options:{budgetMs?:number;parallel?:number}={}) {
  return runStoreQueue(await pendingStores(requestUrl,Date.now()),{budgetMs:options.budgetMs??220_000,parallel:options.parallel??4});
}
