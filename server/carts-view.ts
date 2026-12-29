import { abandonedCartsSyncedAt, getAbandonedCarts, getAccount } from '../db/database';
import { firstCartAt, getCartSettings, getRecoveryOrders } from '../db/cart-recovery';
import { cartSummary, matchRecoveredCarts, MESSAGE_DAYS, newCarts, NEW_HOURS, normalizePhone, RECOVERY_DAYS, type AbandonedCart, type CartContact } from '../lib/abandoned-carts';
import { contactKeys } from '../lib/order-customer';
import { tokenDecrypter } from '../lib/token-crypto';
import { env } from '../lib/env';

// Carritos abandonados con lo que pasó después. El contacto se descifra acá para calcular el código con el que se busca
// si esa persona compró; sale hacia el panel solo para quien puede verlo.
type StoredCart=AbandonedCart&{contactEncrypted:string|null;contactIv:string|null};
type Decrypt=(encrypted:string,iv:string)=>Promise<string>;
const DAY=86_400_000;

export async function cartDecrypter():Promise<Decrypt|null> {
  const key=(env as unknown as {TOKEN_ENCRYPTION_KEY?:string}).TOKEN_ENCRYPTION_KEY;
  // La clave se importa una vez para todos los carritos.
  return key?tokenDecrypter(key).catch(()=>null):null;
}

async function cartsWithRecovery(userId:string,since:string,until:string,decrypt:Decrypt|null,ordersSince=since) {
  // Las órdenes, desde una hora antes (compró y a los minutos quedó otro carrito abierto) hasta que se deja de mirar.
  const [{carts,paidOrders},orders]=await Promise.all([getAbandonedCarts(userId,since,until,ordersSince),getRecoveryOrders(userId,new Date(Date.parse(since)-3600000).toISOString(),new Date(Date.parse(until)+(RECOVERY_DAYS+90+MESSAGE_DAYS)*DAY).toISOString())]);
  const contacts=new Map<string,CartContact|null>();
  const withKeys=await Promise.all((carts as StoredCart[]).map(async({contactEncrypted,contactIv,...cart})=>{
    let contact:CartContact|null=null;
    if(decrypt&&contactEncrypted&&contactIv) {
      try {contact=JSON.parse(await decrypt(contactEncrypted,contactIv)) as CartContact;} catch {contact=null;}
    }
    contacts.set(cart.externalId,contact);
    return {...cart,canContact:Boolean(contact?.email||normalizePhone(contact?.phone||null)),contactKeys:contact?(contactKeys(contact.email,[contact.phone])||'').split(' ').filter(Boolean):[]};
  }));
  const {bought,waiting}=matchRecoveredCarts(withKeys,orders);
  return {carts:withKeys.map(cart=>({...cart,recovery:bought.get(cart.externalId)||null,waitingOrder:waiting.get(cart.externalId)||null})),paidOrders,contacts};
}

export async function cartsView(userId:string,since:string,until:string,canEdit:boolean) {
  const decrypt=await cartDecrypter(),first=await firstCartAt(userId);
  // Período anterior del mismo largo, para comparar la tasa de abandono.
  const length=Date.parse(until)-Date.parse(since),previousSince=new Date(Date.parse(since)-length).toISOString();
  // Si los carritos se guardan desde hace menos que el período, las ventas se cuentan desde el mismo día: si no, la
  // tasa compara pocos carritos contra meses de ventas y da mucho más baja de lo que es.
  const late=Boolean(first&&Date.parse(first)>Date.parse(since)+DAY&&Date.parse(first)<Date.parse(until));
  // Solo se compara si ya había carritos guardados al empezar el período anterior.
  const comparable=Boolean(first&&Date.parse(first)<=Date.parse(previousSince)+DAY);
  const [current,previous,syncedAt,account,settings]=await Promise.all([cartsWithRecovery(userId,since,until,decrypt,late?first!:since),comparable?cartsWithRecovery(userId,previousSince,since,decrypt):null,abandonedCartsSyncedAt(userId),getAccount(userId),getCartSettings(userId)]);
  const summary=cartSummary(current.carts,current.paidOrders),before=previous&&cartSummary(previous.carts,previous.paidOrders);
  const canSeeContacts=canEdit&&Boolean(decrypt);
  // Los códigos del contacto son solo para el cruce: no salen del servidor.
  const visible=<T extends {externalId:string;contactKeys:string[]}>(cart:T)=>({...(({contactKeys:_codes,...rest})=>rest)(cart),contact:canSeeContacts?current.contacts.get(cart.externalId)||null:null});
  return {...summary,previousRate:before&&before.count+previous.paidOrders>0?before.rate:null,rateFrom:late?first:null,recent:summary.recent.map(visible),bought:summary.bought.map(visible),syncedAt,canSeeContacts,storeName:String(account?.store_name||'nuestra tienda'),settings};
}
export type CartsView=Awaited<ReturnType<typeof cartsView>>;

// Los de las últimas 48 horas a los que todavía no se les escribió, para la campanita y el mail de la mañana.
export async function newCartsFor(userId:string,now=Date.now()) {
  const until=new Date(now+60_000).toISOString();
  const {carts}=await cartsWithRecovery(userId,new Date(now-NEW_HOURS*3600000).toISOString(),until,await cartDecrypter());
  return newCarts(carts,now).map(cart=>({id:cart.externalId,total:cart.total,currency:cart.currency,items:cart.items,createdAt:cart.createdAt}));
}
export type NewCart=Awaited<ReturnType<typeof newCartsFor>>[number];
