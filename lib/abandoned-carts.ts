// Carritos abandonados: se guardan sin datos de contacto (solo fecha, importe y productos) y
// se resumen por período: cuántos, cuánta plata quedó en la mesa y qué productos se abandonan.
type UnknownRecord=Record<string,unknown>;
const record=(value:unknown):UnknownRecord=>value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{};
const text=(value:unknown)=>value===null||value===undefined?'':String(value).trim();
const number=(value:unknown)=>{const parsed=Number(value);return Number.isFinite(parsed)?parsed:0;};


// Día en hora argentina (UTC−3): un carrito de las 22 h es de ese día, no del siguiente.
const argentinaDate=(value:string)=>{const time=value.length>10?Date.parse(value):NaN;return Number.isNaN(time)?value.slice(0,10):new Date(time-3*60*60*1000).toISOString().slice(0,10);};
export type CartItem={name:string;quantity:number;price:number;productId:string|null;variantId:string|null};
export type AbandonedCart={externalId:string;createdAt:string;completedAt:string|null;total:number;currency:string;units:number;items:CartItem[];contactedAt?:string|null;contactedBy?:string|null;contactedVia?:string|null;contactKeys?:string[];recovery?:CartRecovery|null};

export function normalizeTiendanubeCheckout(row:UnknownRecord):AbandonedCart|null {
  const externalId=text(row.id);
  const createdAt=text(row.created_at);
  if(!externalId||!createdAt)return null;
  const items=(Array.isArray(row.products)?row.products:[]).map(value=>{
    const item=record(value);
    const name=typeof item.name==='string'?item.name:text(record(item.name).es)||'Producto';
    return {name:name.trim()||'Producto',quantity:Math.max(0,Math.round(number(item.quantity))),price:number(item.price),productId:text(item.product_id)||null,variantId:text(item.variant_id)||null};
  });
  return {externalId,createdAt,completedAt:text(row.completed_at)||null,total:number(row.total),currency:text(row.currency)||'ARS',units:items.reduce((sum,item)=>sum+item.quantity,0),items};
}

// Carrito que terminó en compra. 'platform': la tienda lo marcó completado; 'contact': la misma
// persona (mismo email o teléfono) pagó una orden; 'amount': una orden pagada con el mismo monto y
// al menos un producto del carrito. Siempre dentro de los 7 días siguientes al carrito.
export type CartRecovery={orderId:string|null;orderNumber:string|null;paidAt:string;amount:number;how:'platform'|'contact'|'amount'};
export type RecoveryOrder={id:string;number:string|null;provider:string;createdAt:string;total:number;contactKeys:string[];items:Array<{productId:string|null;variantId:string|null;name:string}>};
export const RECOVERY_DAYS=7;
const DAY_MS=24*60*60*1000;
const cartProvider=(cart:AbandonedCart)=>cart.externalId.startsWith('sh')?'shopify':'tiendanube';
const plainName=(value:string)=>value.toLocaleLowerCase('es-AR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim();

// Órdenes ordenadas por fecha de pago (index = posición) y agrupadas por contacto y por monto, para
// buscar solo entre las que pueden servir: recorrer todas por cada carrito tardaba demasiado con
// muchos carritos y órdenes.
type IndexedOrder={order:RecoveryOrder;time:number;index:number};
const firstFrom=(list:IndexedOrder[],time:number)=>{let low=0,high=list.length;while(low<high){const mid=(low+high)>>1;if(list[mid].time<time)low=mid+1;else high=mid;}return low;};
const earliest=(a:IndexedOrder|null,b:IndexedOrder|null)=>!a?b:!b?a:a.index<=b.index?a:b;

export function matchRecoveredCarts<T extends AbandonedCart&{contactKeys?:string[]}>(carts:T[],orders:RecoveryOrder[]):Map<string,CartRecovery> {
  const result=new Map<string,CartRecovery>();
  const used=new Set<number>();
  const sorted=orders.map(order=>({order,time:Date.parse(order.createdAt)})).filter(item=>Number.isFinite(item.time)).sort((a,b)=>a.time-b.time).map((item,index):IndexedOrder=>({...item,index}));
  const byContact=new Map<string,IndexedOrder[]>(),byAmount=new Map<string,IndexedOrder[]>();
  const push=(map:Map<string,IndexedOrder[]>,key:string,item:IndexedOrder)=>{const list=map.get(key);if(list)list.push(item);else map.set(key,[item]);};
  for(const item of sorted){for(const key of new Set(item.order.contactKeys))push(byContact,key,item);push(byAmount,`${item.order.provider}:${Math.round(item.order.total)}`,item);}
  // La primera orden de la lista (la que se pagó antes) del mismo canal, dentro de los 7 días del carrito.
  const firstIn=(list:IndexedOrder[]|undefined,cart:T,start:number,ok:(item:IndexedOrder)=>boolean)=>{
    if(!list)return null;
    const provider=cartProvider(cart),end=start+RECOVERY_DAYS*DAY_MS;
    for(let at=firstFrom(list,start);at<list.length&&list[at].time<=end;at++){const item=list[at];if(item.order.provider===provider&&ok(item))return item;}
    return null;
  };
  const recovery=(item:IndexedOrder,how:'contact'|'amount'):CartRecovery=>({orderId:item.order.id,orderNumber:item.order.number,paidAt:item.order.createdAt,amount:item.order.total,how});
  for(const cart of carts)if(cart.completedAt)result.set(cart.externalId,{orderId:null,orderNumber:null,paidAt:cart.completedAt,amount:cart.total,how:'platform'});
  const open=carts.filter(cart=>!cart.completedAt&&Number.isFinite(Date.parse(cart.createdAt))).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  // 1) Misma persona: una orden puede cerrar varios carritos suyos (volvió a intentar antes de pagar).
  for(const cart of open) {
    const keys=new Set(cart.contactKeys||[]);
    if(!keys.size)continue;
    const start=Date.parse(cart.createdAt);
    let best:IndexedOrder|null=null;
    for(const key of keys)best=earliest(best,firstIn(byContact.get(key),cart,start,()=>true));
    if(best){used.add(best.index);result.set(cart.externalId,recovery(best,'contact'));}
  }
  // 2) Sin contacto en común: mismo monto (hasta $ 1 de diferencia) y al menos un producto igual.
  // Cada orden cierra un solo carrito: el más cercano antes de pagar.
  for(const cart of open) {
    if(result.has(cart.externalId))continue;
    const products=new Set(cart.items.flatMap(item=>[item.productId&&`p:${item.productId}`,item.variantId&&`v:${item.variantId}`,`n:${plainName(item.name)}`].filter(Boolean) as string[]));
    const sameProduct=(order:RecoveryOrder)=>order.items.some(item=>(item.productId&&products.has(`p:${item.productId}`))||(item.variantId&&products.has(`v:${item.variantId}`))||(item.name&&products.has(`n:${plainName(item.name)}`)));
    const start=Date.parse(cart.createdAt),amount=Math.round(cart.total),provider=cartProvider(cart);
    // Hasta $ 1 de diferencia: la orden está en el grupo del mismo monto redondeado o en uno de al lado.
    let best:IndexedOrder|null=null;
    for(const delta of [-1,0,1])best=earliest(best,firstIn(byAmount.get(`${provider}:${amount+delta}`),cart,start,item=>!used.has(item.index)&&Math.abs(item.order.total-cart.total)<=1&&sameProduct(item.order)));
    if(best){used.add(best.index);result.set(cart.externalId,recovery(best,'amount'));}
  }
  return result;
}

type SummaryCart=AbandonedCart&{recovery?:CartRecovery|null};
export function cartSummary<T extends SummaryCart>(carts:T[],paidOrders:number) {
  const recoveryOf=(cart:T)=>cart.recovery||(cart.completedAt?{orderId:null,orderNumber:null,paidAt:cart.completedAt,amount:cart.total,how:'platform' as const}:null);
  const open=carts.filter(cart=>!recoveryOf(cart));
  const bought=carts.filter(cart=>recoveryOf(cart));
  const value=open.reduce((sum,cart)=>sum+cart.total,0);
  const products=new Map<string,{name:string;carts:number;units:number;value:number}>();
  for(const cart of open) {
    const seen=new Set<string>();
    // El importe de cada producto es su parte del total del carrito (con descuentos), así la tabla
    // suma lo mismo que "Plata en carritos sin comprar".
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
  // Una orden que cerró varios carritos de la misma persona se cuenta una vez.
  const recoveryKey=(cart:T)=>{const recovery=recoveryOf(cart)!;return recovery.orderId?`o:${recovery.orderId}`:`c:${cart.externalId}`;};
  const orderAmounts=(list:T[])=>{const seen=new Set<string>();let sum=0;for(const cart of list){const key=recoveryKey(cart);if(seen.has(key))continue;seen.add(key);sum+=recoveryOf(cart)!.amount;}return sum;};
  // Por día: la plata de los carritos de ese día, separada en "sin comprar" y "compraron después".
  // "Compraron después" suma lo que se pagó (la orden), una vez por orden, en el día del primer carrito
  // que cerró: así las barras suman lo mismo que el total de la leyenda.
  const firstCart=new Map<string,T>();
  for(const cart of bought){const key=recoveryKey(cart),current=firstCart.get(key);if(!current||cart.createdAt<current.createdAt)firstCart.set(key,cart);}
  const days=new Map<string,{date:string;carts:number;value:number;recoveredCarts:number;recovered:number}>();
  for(const cart of carts) {
    const date=argentinaDate(cart.createdAt);
    const day=days.get(date)||{date,carts:0,value:0,recoveredCarts:0,recovered:0};
    const recovery=recoveryOf(cart);
    if(recovery){day.recoveredCarts++;if(firstCart.get(recoveryKey(cart))===cart)day.recovered+=recovery.amount;}else{day.carts++;day.value+=cart.total;}
    days.set(date,day);
  }
  // Contactados que todavía no compraron (los que compraron después de tu mensaje van en recoveredAfterContact).
  const contacted=open.filter(cart=>cart.contactedAt);
  // Recuperado después del mensaje: se pagó más tarde que el contacto.
  const recoveredAfterContact=bought.filter(cart=>cart.contactedAt&&recoveryOf(cart)!.paidAt>=cart.contactedAt);
  const afterContact=new Set(recoveredAfterContact);
  const recoveredAlone=bought.filter(cart=>!afterContact.has(cart));
  return {
    count:open.length,value,average:open.length?value/open.length:0,
    recovered:bought.length,
    recoveredValue:orderAmounts(bought),
    recoveredAlone:recoveredAlone.length,
    contacted:contacted.length,
    recoveredAfterContact:recoveredAfterContact.length,
    recoveredAfterContactValue:orderAmounts(recoveredAfterContact),
    pendingContact:open.filter(cart=>!cart.contactedAt).length,
    pendingContactValue:open.reduce((sum,cart)=>cart.contactedAt?sum:sum+cart.total,0),
    // De cada 100 compras que empezaron con datos de contacto, cuántas no se terminaron. Los carritos
    // que se compraron después ya no cuentan como abandonados (su orden está en paidOrders).
    rate:open.length+paidOrders?open.length/(open.length+paidOrders):0,
    topProducts:[...products.values()].sort((a,b)=>b.carts-a.carts||b.value-a.value).slice(0,10),
    daily:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),
    // Primero los que falta contactar; los contactados, después.
    recent:open.slice().sort((a,b)=>Number(Boolean(a.contactedAt))-Number(Boolean(b.contactedAt))||b.createdAt.localeCompare(a.createdAt)).slice(0,60),
    bought:bought.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,20).map(cart=>({...cart,recovery:recoveryOf(cart)!})),
  };
}

// Grupo de "Para contactar": de hoy (menos de 24 h), de esta semana (hasta 7 días) o más viejos.
export function cartAgeGroup(createdAt:string,now:number) {
  const hours=(now-Date.parse(createdAt))/3600000;
  return hours<24?'hoy':hours<=24*RECOVERY_DAYS?'semana':'viejos';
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

export function recoveryMessage(storeName:string,name:string|null,url:string|null) {
  const hello=name?`¡Hola ${name.split(' ')[0]}!`:'¡Hola!';
  return `${hello} Te escribimos de ${storeName}. Vimos que dejaste productos en tu carrito.${url?` Podés terminar tu compra acá: ${url}`:''} Si tenés alguna duda, contanos.`;
}
