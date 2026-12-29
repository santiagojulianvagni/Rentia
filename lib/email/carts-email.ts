import { APP_URL, render, type Email } from './templates';

// Mail de la mañana con los carritos nuevos. Va el producto y el importe, sin el nombre ni el contacto del comprador:
// esos datos se ven solo adentro del panel.
export type CartNoticeRow={total:number;currency:string;items:Array<{name:string;quantity:number}>};
const hello=(name:string|null)=>{const first=(name||'').trim().split(/\s+/)[0];return first?`¡Hola, ${first}!`:'¡Hola!';};
const price=(value:number,currency:string)=>`${currency==='ARS'?'$':currency} ${Math.round(value).toLocaleString('es-AR')}`;
const label=({items}:CartNoticeRow)=>{const first=items[0];if(!first)return 'Carrito';const name=first.quantity>1?`${first.name} ×${first.quantity}`:first.name;return items.length>1?`${name} y ${items.length-1} más`:name;};
const MAX_ROWS=8;

export function cartsEmail(input:{ownerName:string|null;storeName:string;carts:CartNoticeRow[]}):Email {
  const count=input.carts.length,rest=count-MAX_ROWS,currency=input.carts[0]?.currency||'ARS',total=price(input.carts.reduce((sum,cart)=>sum+cart.total,0),currency);
  return {subject:count===1?`1 carrito nuevo para recuperar (${total})`:`${count} carritos nuevos para recuperar (${total})`,...render({
    preheader:'Tenés el mensaje listo para mandar por WhatsApp o por mail.',
    eyebrow:'Carritos abandonados',title:count===1?'Alguien dejó un carrito sin pagar':`${count} personas dejaron un carrito sin pagar`,greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:count===1?`En ${input.storeName} alguien dejó sus datos y no terminó de pagar. Escribile hoy: cuanto antes, más chances de que compre.`:`En ${input.storeName} dejaron sus datos y no terminaron de pagar. Escribiles hoy: cuanto antes, más chances de que compren.`},
      {kind:'rows',rows:input.carts.slice(0,MAX_ROWS).map(cart=>[label(cart),price(cart.total,cart.currency)] as [string,string])},
      ...(rest>0?[{kind:'p' as const,text:rest===1?'Y 1 carrito más en el panel.':`Y ${rest} carritos más en el panel.`}]:[]),
    ],
    cta:{label:count===1?'Escribirle':'Escribirles',url:`${APP_URL}/panel?section=carritos`},
    note:'En el panel tenés el mensaje listo para mandar por WhatsApp o por mail. Este aviso se puede apagar en Carritos abandonados.',
  })};
}
