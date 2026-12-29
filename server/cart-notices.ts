import { cartMailUsers } from '../db/cart-recovery';
import { cartsEmail } from '../lib/email/carts-email';
import { sendEmail } from '../lib/email/send';
import { notifyMany, storeName, type Sender } from '../lib/notifications';
import { newCartsFor } from './carts-view';

// Mail de la mañana con los carritos nuevos. Cada carrito se avisa una sola vez (queda en email_log).
const TIME_LIMIT=20_000;
export async function cartNotices(userId:string,now=new Date(),send:Sender=sendEmail) {
  const carts=await newCartsFor(userId,now.getTime());
  return notifyMany(userId,carts.map(cart=>({kind:'cart_new',ref:cart.id})),(account,fresh)=>{
    const list=carts.filter(cart=>fresh.some(key=>key.ref===cart.id));
    return list.length?cartsEmail({ownerName:account.owner_name,storeName:storeName(account),carts:list}):null;
  },send);
}

export async function dailyCartNotices(now=new Date(),send:Sender=sendEmail) {
  const result={sent:0,checked:0},started=Date.now();
  for(const userId of await cartMailUsers()) {
    if(Date.now()-started>TIME_LIMIT)break;
    result.checked++;
    const sent=await cartNotices(userId,now,send).catch(()=>({sent:false}));
    if(sent.sent)result.sent++;
  }
  return result;
}
