import {getAccount} from '../db/database';
import {firstCustomerOrderAt, getCustomerItems, getProductStates} from '../db/customers';
import {customerWorth, lifetimeStart} from '../lib/lifetime';
import {argentinaDay, argentinaDayStart} from '../lib/local-date';
import {visibleHistoryFrom} from './analytics-window';
import {adSpendDetail} from './customer-origin';
import {customerOrders} from './customers-view';

// Cuánto vale un cliente: siempre con los últimos 12 meses enteros (o lo que muestra el plan). Son las mismas cuentas por venta y
// la misma publicidad que Clientes: Meta, Google y TikTok. Product Ads vende en Mercado Libre, donde no se sabe quién compra.
export async function lifetimeView(userId:string,now=Date.now()) {
  const today=argentinaDay(new Date(now).toISOString()),start=lifetimeStart(today,await visibleHistoryFrom(userId)),since=argentinaDayStart(start),until=new Date(now).toISOString();
  const [orders,items,products,historySince,account]=await Promise.all([customerOrders(userId,since,until),getCustomerItems(userId,since,until),getProductStates(userId),firstCustomerOrderAt(userId),getAccount(userId)]);
  const ads=await adSpendDetail(userId,start,today,String(account?.currency||'ARS').toUpperCase());
  return {
    ...customerWorth({orders,items,products,ads:ads.daily,start,now}),historySince,
    ads:{connected:Object.values(ads.spend).some(channel=>channel.connected||channel.manual>0),missingDays:Math.max(...Object.values(ads.spend).map(channel=>channel.missingDays))},
  };
}
export type LifetimeView=Awaited<ReturnType<typeof lifetimeView>>;
