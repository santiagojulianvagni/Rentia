// Mensajes para recuperar carritos: el primero, el de insistir a quien no contestó y un cupón para los carritos de
// más de 7 días. Se guardan en la cuenta: son los mismos en la compu, en el celular y para todo el equipo.
import { DEFAULT_RECOVERY_TEMPLATE } from './abandoned-carts';

export type CartCoupon={on:boolean;code:string;percent:number};
export type CartMessages={first:string;second:string;coupon:CartCoupon};
export const DEFAULT_SECOND_TEMPLATE='¡Hola {nombre}! ¿Pudiste ver mi mensaje? Tu carrito con {producto} sigue guardado. Si te quedó alguna duda con el envío o el pago, contame. {link}';
export const DEFAULT_CART_MESSAGES:CartMessages={first:DEFAULT_RECOVERY_TEMPLATE,second:DEFAULT_SECOND_TEMPLATE,coupon:{on:false,code:'',percent:10}};
export const MESSAGE_MAX=600;
// Desde cuándo conviene insistir y cuántas veces se le escribe como mucho a una misma persona.
export const INSIST_DAYS=2,MAX_MESSAGES=2;

const text=(value:unknown,fallback:string)=>typeof value==='string'&&value.trim()?value.slice(0,MESSAGE_MAX):fallback;
export function cleanCartMessages(value:unknown):CartMessages {
  const row=value&&typeof value==='object'?value as Partial<Record<keyof CartMessages,unknown>>:{},coupon=row.coupon&&typeof row.coupon==='object'?row.coupon as Partial<CartCoupon>:{};
  return {first:text(row.first,DEFAULT_CART_MESSAGES.first),second:text(row.second,DEFAULT_CART_MESSAGES.second),coupon:{on:coupon.on===true,code:typeof coupon.code==='string'?coupon.code.trim().slice(0,40):'',percent:Math.max(1,Math.min(90,Math.round(Number(coupon.percent)||10)))}};
}
