// Carritos abandonados: se guardan sin datos de contacto (solo fecha, importe y productos) y
// se resumen por período: cuántos, cuánta plata quedó en la mesa y qué productos se abandonan.
type UnknownRecord=Record<string,unknown>;
const record=(value:unknown):UnknownRecord=>value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{};
const text=(value:unknown)=>value===null||value===undefined?'':String(value).trim();
const number=(value:unknown)=>{const parsed=Number(value);return Number.isFinite(parsed)?parsed:0;};


// Día en hora argentina (UTC−3): un carrito de las 22 h es de ese día, no del siguiente.
const argentinaDate=(value:string)=>{const time=value.length>10?Date.parse(value):NaN;return Number.isNaN(time)?value.slice(0,10):new Date(time-3*60*60*1000).toISOString().slice(0,10);};
export type CartItem={name:string;quantity:number;price:number;productId:string|null;variantId:string|null};
// Hasta dónde llegó: dejó sus datos, eligió el envío o eligió cómo pagar. null: la tienda no lo informó.
export type CartStep='datos'|'envio'|'pago';
export type AbandonedCart={externalId:string;createdAt:string;completedAt:string|null;total:number;currency:string;units:number;items:CartItem[];reached?:CartStep|null;shippingOption?:string|null;shippingCost?:number|null;contactedAt?:string|null;firstContactedAt?:string|null;contactCount?:number;contactedBy?:string|null;contactedVia?:string|null;contactKeys?:string[];recovery?:CartRecovery|null;
  // Hizo la orden y todavía no la pagó (número de la orden).
  waitingOrder?:string|null;
  // false: no dejó mail ni teléfono, o ya se borró a los 90 días.
  canContact?:boolean};

const given=(value:unknown)=>{const found=typeof value==='string'||typeof value==='number'?text(value):text(record(value).name)||text(record(value).code);return /^(?:null|none|not[-_ ]?provided)$/i.test(found)?'':found;};
export function normalizeTiendanubeCheckout(row:UnknownRecord):AbandonedCart|null {
  const externalId=text(row.id);
  const createdAt=text(row.created_at);
  if(!externalId||!createdAt)return null;
  const items=(Array.isArray(row.products)?row.products:[]).map(value=>{
    const item=record(value);
    const name=typeof item.name==='string'?item.name:text(record(item.name).es)||'Producto';
    return {name:name.trim()||'Producto',quantity:Math.max(0,Math.round(number(item.quantity))),price:number(item.price),productId:text(item.product_id)||null,variantId:text(item.variant_id)||null};
  });
  const shipping=given(row.shipping_option)||given(row.shipping),payment=given(row.gateway)||given(record(row.payment_details).method);
  return {externalId,createdAt,completedAt:text(row.completed_at)||null,reached:payment?'pago':shipping?'envio':'shipping_option' in row||'gateway' in row?'datos':null,shippingOption:shipping.slice(0,120)||null,shippingCost:shipping&&text(row.shipping_cost_customer)?number(row.shipping_cost_customer):null,total:number(row.total),currency:text(row.currency)||'ARS',units:items.reduce((sum,item)=>sum+item.quantity,0),items};
}

// Carrito que terminó en compra. 'platform': la tienda lo marcó completado; 'contact': la misma persona (mismo email o
// teléfono) pagó una orden. Un mismo monto con el mismo producto no alcanza: en una tienda que vende casi siempre lo
// mismo, esa compra suele ser de otra persona.
export type CartRecovery={orderId:string|null;orderNumber:string|null;paidAt:string;amount:number;how:'platform'|'contact'};
export type RecoveryOrder={id:string;number:string|null;provider:string;createdAt:string;total:number;contactKeys:string[];paid:boolean};
// Hasta cuándo se mira si compró: 30 días desde el carrito o 14 desde el último mensaje, lo que termine después.
export const RECOVERY_DAYS=30,MESSAGE_DAYS=14;
const DAY_MS=24*60*60*1000;
// Si la persona pagó y a los minutos quedó otro carrito suyo abierto, ya compró: no hay que escribirle.
const JUST_PAID_MS=60*60*1000;
export const cartProvider=(cart:Pick<AbandonedCart,'externalId'>)=>cart.externalId.startsWith('sh')?'shopify' as const:'tiendanube' as const;

export function matchRecoveredCarts<T extends AbandonedCart>(carts:T[],orders:RecoveryOrder[]):{bought:Map<string,CartRecovery>;waiting:Map<string,string>} {
  const bought=new Map<string,CartRecovery>(),waiting=new Map<string,string>();
  // Órdenes de cada persona, por fecha.
  const byContact=new Map<string,Array<{order:RecoveryOrder;time:number}>>();
  for(const order of orders) {
    const time=Date.parse(order.createdAt);
    if(!Number.isFinite(time))continue;
    for(const key of new Set(order.contactKeys)){const id=`${order.provider}:${key}`,list=byContact.get(id);if(list)list.push({order,time});else byContact.set(id,[{order,time}]);}
  }
  for(const list of byContact.values())list.sort((a,b)=>a.time-b.time);
  for(const cart of carts) {
    if(cart.completedAt){bought.set(cart.externalId,{orderId:null,orderNumber:null,paidAt:cart.completedAt,amount:cart.total,how:'platform'});continue;}
    const start=Date.parse(cart.createdAt),message=Date.parse(cart.contactedAt||'');
    if(!Number.isFinite(start))continue;
    const end=Math.max(start+RECOVERY_DAYS*DAY_MS,Number.isFinite(message)?message+MESSAGE_DAYS*DAY_MS:0);
    let paid:{order:RecoveryOrder;time:number}|null=null,open:{order:RecoveryOrder;time:number}|null=null;
    for(const key of new Set(cart.contactKeys||[]))for(const item of byContact.get(`${cartProvider(cart)}:${key}`)||[]) {
      if(item.time<start-JUST_PAID_MS||item.time>end)continue;
      if(item.order.paid){if(!paid||item.time<paid.time)paid=item;}else if(!open||item.time>open.time)open=item;
    }
    if(paid)bought.set(cart.externalId,{orderId:paid.order.id,orderNumber:paid.order.number,paidAt:paid.order.createdAt,amount:paid.order.total,how:'contact'});
    else if(open)waiting.set(cart.externalId,open.order.number||open.order.id);
  }
  return {bought,waiting};
}

// Una fila por persona: si alguien dejó dos carritos, cuenta el último (la plata no se suma dos veces). Si volvió a
// dejar un carrito después de tu mensaje, vuelve a la lista para escribirle y se avisa que ya le escribiste.
export type CartPerson<T>=T&{ids:string[];tries:number;writtenBefore:string|null};
export function cartPeople<T extends AbandonedCart>(carts:T[]):Array<CartPerson<T>> {
  const groups:Array<{carts:T[]}>=[],byKey=new Map<string,{carts:T[]}>();
  for(const cart of carts.slice().sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))) {
    const keys=(cart.contactKeys||[]).map(key=>`${cartProvider(cart)}:${key}`);
    const found=[...new Set(keys.map(key=>byKey.get(key)).filter(group=>group!==undefined))];
    const group=found[0]||{carts:[]};
    if(!found.length)groups.push(group);
    // Un mail y un teléfono que venían separados resultan ser la misma persona: se juntan.
    for(const other of found.slice(1)){group.carts.push(...other.carts);other.carts=[];for(const [key,value] of byKey)if(value===other)byKey.set(key,group);}
    group.carts.push(cart);
    for(const key of keys)byKey.set(key,group);
  }
  return groups.filter(group=>group.carts.length).map(group=>{
    const list=group.carts.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)),last=list[0];
    const written=list.filter(cart=>cart.contactedAt).sort((a,b)=>Date.parse(b.contactedAt!)-Date.parse(a.contactedAt!))[0]||null;
    const current=written&&Date.parse(written.contactedAt!)>=Date.parse(last.createdAt)?written:null;
    return {...last,contactedAt:current?.contactedAt||null,firstContactedAt:current?.firstContactedAt||current?.contactedAt||null,contactCount:current?current.contactCount||1:0,contactedBy:current?.contactedBy||null,contactedVia:current?.contactedVia||null,ids:list.map(cart=>cart.externalId),tries:list.length,writtenBefore:!current&&written?written.contactedAt!:null};
  });
}

// Compró después de tu mensaje: pagó cuando ya le habías escrito y no más de 14 días después del último.
const afterMessage=(cart:AbandonedCart,recovery:CartRecovery)=>{
  const paid=Date.parse(recovery.paidAt),first=Date.parse(cart.firstContactedAt||cart.contactedAt||''),last=Date.parse(cart.contactedAt||'');
  return Number.isFinite(first)&&paid>=first&&paid<=last+MESSAGE_DAYS*DAY_MS;
};

export const LIST_LIMIT=200;
export function cartSummary<T extends AbandonedCart>(carts:T[],paidOrders:number) {
  const recoveryOf=(cart:T)=>cart.recovery||(cart.completedAt?{orderId:null,orderNumber:null,paidAt:cart.completedAt,amount:cart.total,how:'platform' as const}:null);
  const open=cartPeople(carts.filter(cart=>!recoveryOf(cart)));
  const closed=carts.filter(cart=>recoveryOf(cart));
  const value=open.reduce((sum,cart)=>sum+cart.total,0);
  const products=new Map<string,{name:string;carts:number;units:number;value:number}>();
  for(const cart of open) {
    const seen=new Set<string>();
    // El importe de cada producto es su parte del total del carrito (con descuentos), así la tabla
    // suma lo mismo que "Plata sin cobrar".
    const listTotal=cart.items.reduce((sum,item)=>sum+item.quantity*item.price,0);
    const scale=listTotal>0?cart.total/listTotal:1;
    for(const item of cart.items) {
      const key=item.productId||item.name;
      const row=products.get(key)||{name:item.name,carts:0,units:0,value:0};
      if(!seen.has(key)){row.carts++;seen.add(key);}
      row.units+=item.quantity;row.value+=item.quantity*item.price*scale;
      products.set(key,row);
    }
  }
  // Una orden que cerró varios carritos de la misma persona es una sola compra: queda el primer carrito, y cuenta
  // como recuperada por tu mensaje si le habías escrito por cualquiera de ellos.
  const purchases=new Map<string,{cart:T;recovery:CartRecovery;byMessage:boolean}>();
  for(const cart of closed) {
    const recovery=recoveryOf(cart)!,key=recovery.orderId?`o:${recovery.orderId}`:`c:${cart.externalId}`,found=purchases.get(key),byMessage=afterMessage(cart,recovery);
    purchases.set(key,!found?{cart,recovery,byMessage}:{cart:Date.parse(cart.createdAt)<Date.parse(found.cart.createdAt)?cart:found.cart,recovery,byMessage:found.byMessage||byMessage});
  }
  const bought=[...purchases.values()],written=bought.filter(item=>item.byMessage),paid=(list:typeof bought)=>list.reduce((sum,item)=>sum+item.recovery.amount,0);
  // Por día: la plata de los carritos de ese día, separada en "sin comprar" y "compraron después" (lo que se pagó).
  const days=new Map<string,{date:string;carts:number;value:number;recoveredCarts:number;recovered:number}>();
  const dayOf=(cart:T)=>{const date=argentinaDate(cart.createdAt),day=days.get(date)||{date,carts:0,value:0,recoveredCarts:0,recovered:0};days.set(date,day);return day;};
  for(const cart of open){const day=dayOf(cart);day.carts++;day.value+=cart.total;}
  for(const {cart,recovery} of bought){const day=dayOf(cart);day.recoveredCarts++;day.recovered+=recovery.amount;}
  // Sin mail ni teléfono no hay a quién escribirle, y quien ya hizo la orden solo tiene que pagarla.
  const reachable=open.filter(cart=>cart.canContact!==false),waiting=reachable.filter(cart=>cart.waitingOrder),pending=reachable.filter(cart=>!cart.contactedAt&&!cart.waitingOrder);
  const newest=(a:{createdAt:string},b:{createdAt:string})=>Date.parse(b.createdAt)-Date.parse(a.createdAt);
  const steps=open.filter(cart=>cart.reached),at=(step:CartStep)=>steps.filter(cart=>cart.reached===step).length;
  return {
    count:open.length,value,average:open.length?value/open.length:0,
    recovered:bought.length,recoveredValue:paid(bought),
    recoveredAlone:bought.length-written.length,recoveredAloneValue:paid(bought)-paid(written),
    recoveredAfterContact:written.length,recoveredAfterContactValue:paid(written),
    contacted:reachable.filter(cart=>cart.contactedAt).length,waiting:waiting.length,
    pendingContact:pending.length,pendingContactValue:pending.reduce((sum,cart)=>sum+cart.total,0),
    unreachable:open.length-reachable.length,
    // De cada 100 compras que empezaron con datos de contacto, cuántas no se terminaron.
    rate:open.length+paidOrders?open.length/(open.length+paidOrders):0,
    steps:{total:steps.length,datos:at('datos'),envio:at('envio'),pago:at('pago')},
    topProducts:[...products.values()].sort((a,b)=>b.carts-a.carts||b.value-a.value).slice(0,10),
    daily:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),
    // Primero los que falta contactar, del más nuevo al más viejo; los contactados y los que no dejaron datos, después.
    recent:open.slice().sort((a,b)=>Number(a.canContact===false)-Number(b.canContact===false)||Number(Boolean(a.contactedAt))-Number(Boolean(b.contactedAt))||newest(a,b)).slice(0,LIST_LIMIT),
    bought:bought.sort((a,b)=>newest(a.cart,b.cart)).slice(0,LIST_LIMIT).map(({cart,recovery,byMessage})=>({...cart,recovery,byMessage})),
  };
}

// Carritos nuevos para escribirles (hasta 48 horas): los que avisan la campanita y el mail de la mañana.
export const NEW_HOURS=48;
export const newCarts=<T extends AbandonedCart>(carts:T[],now:number)=>cartPeople(carts.filter(cart=>!cart.recovery&&!cart.completedAt)).filter(cart=>cart.canContact!==false&&!cart.contactedAt&&!cart.waitingOrder&&now-Date.parse(cart.createdAt)<=NEW_HOURS*3600000);

// Grupo de "Para contactar": de hoy (menos de 24 h), de esta semana (hasta 7 días) o más viejos.
export function cartAgeGroup(createdAt:string,now:number) {
  const hours=(now-Date.parse(createdAt))/3600000;
  return hours<24?'hoy':hours<=24*7?'semana':'viejos';
}

// "Pagó la orden #578 al día siguiente": cuándo se compró, contado en días de Argentina.
export function recoveryLabel(createdAt:string,recovery:CartRecovery) {
  const days=Math.max(0,Math.round((Date.parse(`${argentinaDate(recovery.paidAt)}T12:00:00Z`)-Date.parse(`${argentinaDate(createdAt)}T12:00:00Z`))/DAY_MS));
  const when=days===0?'el mismo día':days===1?'al día siguiente':`a los ${days} días`;
  return recovery.orderNumber?`Pagó la orden #${recovery.orderNumber} ${when}`:`Compró ${when}`;
}

// "Maira Rodríguez" → "Maira R.": alcanza para reconocerla en la lista.
export function shortName(name:string|null) {
  const parts=(name||'').trim().split(/\s+/).filter(Boolean);
  if(!parts.length)return null;
  return parts.length===1?parts[0]:`${parts[0]} ${parts.slice(1).map(part=>`${part[0].toLocaleUpperCase('es-AR')}.`).join(' ')}`;
}

// Mensaje editable: {nombre}, {producto}, {link} y {tienda}. Sin nombre queda "¡Hola!"; sin link,
// se saca. El cupón (si lo sumás) va al final y es uno que ya exista en tu tienda.
export const DEFAULT_RECOVERY_TEMPLATE='¡Hola {nombre}! Vi que te quedó {producto} en el carrito de {tienda}. ¿Te ayudo a terminar la compra? {link}';
export function fillRecoveryTemplate(template:string,values:{name:string|null;product:string|null;link:string|null;store:string;coupon?:{code:string;percent:number}|null}) {
  const first=(values.name||'').trim().split(/\s+/)[0]||'';
  let text=template
    .replace(/\s*\{nombre\}/g,first?` ${first}`:'')
    .replace(/\{producto\}/g,values.product||'tus productos')
    .replace(/\{tienda\}/g,values.store)
    .replace(/\{link\}/g,values.link||'');
  const code=values.coupon?.code.trim();
  if(code&&values.coupon!.percent>0)text=`${text.trim()} Te dejo un ${values.coupon!.percent} % de descuento con el código ${code}.`;
  return text.replace(/[ \t]{2,}/g,' ').replace(/ ([!?.,])/g,'$1').trim();
}

// Contacto del comprador para recuperar la venta. Se guarda cifrado, se borra a los 90 días y
// solo lo ven el propietario y los administradores de la tienda.
export type CartContact={name:string|null;email:string|null;phone:string|null;recoveryUrl:string|null};
export function checkoutContact(row:UnknownRecord):CartContact|null {
  const contact={name:text(row.contact_name)||null,email:text(row.contact_email)||null,phone:text(row.contact_phone)||null,recoveryUrl:/^https:\/\//.test(text(row.abandoned_checkout_url))?text(row.abandoned_checkout_url):null};
  return contact.name||contact.email||contact.phone||contact.recoveryUrl?contact:null;
}

// Teléfono en formato internacional (los celulares argentinos, 549 + área + número), o null.
export function normalizePhone(phone:string|null) {
  let digits=(phone||'').replace(/\D/g,'');
  if(!digits)return null;
  if(digits.startsWith('00'))digits=digits.slice(2);
  if(digits.startsWith('0'))digits=digits.slice(1);
  // Formato local con 15 (11 15 5555-0000): se saca el 15 que va después del código de área.
  if(digits.length===12&&!digits.startsWith('54'))for(const area of [2,3,4]) if(digits.slice(area,area+2)==='15'){digits=digits.slice(0,area)+digits.slice(area+2);break;}
  if(digits.startsWith('54')&&!digits.startsWith('549')&&digits.length===12)digits=`549${digits.slice(2)}`;
  else if(!digits.startsWith('54')&&digits.length===10)digits=`549${digits}`;
  if(digits.length<11||digits.length>15)return null;
  return digits;
}

// Link de WhatsApp con un mensaje listo.
export function whatsappLink(phone:string|null,message:string) {
  const digits=normalizePhone(phone);
  return digits?`https://wa.me/${digits}?text=${encodeURIComponent(message)}`:null;
}
