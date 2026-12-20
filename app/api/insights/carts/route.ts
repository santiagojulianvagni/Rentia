import { abandonedCartsSyncedAt, analyticsWindow, getAbandonedCarts, getAccount } from '../../../../db/database';
import { firstCartAt, getRecoveryOrders } from '../../../../db/cart-recovery';
import {planAnalyticsRange} from '../../../../server/analytics-window';
import { cartSummary, matchRecoveredCarts, RECOVERY_DAYS, type AbandonedCart, type CartContact } from '../../../../lib/abandoned-carts';
import { contactKeys } from '../../../../lib/order-customer';
import { windowPeriod } from '../../../../lib/chart-series';
import { canEditArea } from '../../../../server/team-permissions';
import { tokenDecrypter } from '../../../../lib/token-crypto';
import { env } from '../../../../lib/env';
import { route } from '../../../../server/http/route';

type StoredCart=AbandonedCart&{contactEncrypted:string|null;contactIv:string|null};
type Decrypt=(encrypted:string,iv:string)=>Promise<string>;
const DAY=24*60*60*1000;

// Carritos de un período con lo que pasó después: se cruzan con las órdenes pagadas de los 7 días
// siguientes (misma persona, o mismo monto y producto). El contacto se descifra acá solo para
// calcular el código anónimo con el que se cruza; no sale de esta función.
async function cartsWithRecovery(userId:string,since:string,until:string,decrypt:Decrypt|null) {
  const recoveryUntil=new Date(Date.parse(until)+RECOVERY_DAYS*DAY).toISOString();
  const [{carts,paidOrders},orders]=await Promise.all([getAbandonedCarts(userId,since,until),getRecoveryOrders(userId,since,recoveryUntil)]);
  const contacts=new Map<string,CartContact|null>();
  const withKeys=await Promise.all((carts as StoredCart[]).map(async cart=>{
    let contact:CartContact|null=null;
    if(decrypt&&cart.contactEncrypted&&cart.contactIv) {
      try {contact=JSON.parse(await decrypt(cart.contactEncrypted,cart.contactIv)) as CartContact;} catch {contact=null;}
    }
    contacts.set(cart.externalId,contact);
    return {...cart,contactKeys:contact?(contactKeys(contact.email,[contact.phone])||'').split(' ').filter(Boolean):[]};
  }));
  const recovered=matchRecoveredCarts(withKeys,orders);
  return {carts:withKeys.map(({contactKeys:_keys,...cart})=>({...cart,recovery:recovered.get(cart.externalId)||null})),paidOrders,contacts};
}

// Carritos abandonados del período. El contacto del comprador se muestra solo al propietario o a
// un administrador, y solo de los carritos que se listan.
export const GET=route({},async({user,url})=>{
  const {days,range}=await planAnalyticsRange(user.id,url);
  const span=analyticsWindow(days,0,range),{since,until}=span;
  const key=(env as unknown as {TOKEN_ENCRYPTION_KEY?:string}).TOKEN_ENCRYPTION_KEY;
  // La clave se importa una vez para todos los carritos de los dos períodos.
  const decrypt=key?await tokenDecrypter(key).catch(()=>null):null;
  // Período anterior del mismo largo, para comparar la tasa de abandono.
  const length=Date.parse(until)-Date.parse(since),previousSince=new Date(Date.parse(since)-length).toISOString();
  const [current,previous,syncedAt,account,canEdit,first]=await Promise.all([cartsWithRecovery(user.id,since,until,decrypt),cartsWithRecovery(user.id,previousSince,since,decrypt),abandonedCartsSyncedAt(user.id),getAccount(user.id),canEditArea(user,'ventas'),firstCartAt(user.id)]);
  const summary=cartSummary(current.carts,current.paidOrders);
  const before=cartSummary(previous.carts,previous.paidOrders);
  const canSeeContacts=canEdit&&Boolean(decrypt);
  const visible=<T extends {externalId:string;contactEncrypted:string|null;contactIv:string|null}>({contactEncrypted:_sealed,contactIv:_iv,...cart}:T)=>({...cart,contact:canSeeContacts?current.contacts.get(cart.externalId)||null:null});
  // Solo si ya había carritos guardados al empezar el período anterior (si no, la tasa daría 0 %).
  const comparable=Boolean(first&&Date.parse(first)<=Date.parse(previousSince)+DAY)&&before.count+previous.paidOrders>0;
  return {...summary,period:windowPeriod(span),previousRate:comparable?before.rate:null,recent:summary.recent.map(visible),bought:summary.bought.map(visible),syncedAt,canSeeContacts,storeName:String(account?.store_name||'nuestra tienda')};
});
