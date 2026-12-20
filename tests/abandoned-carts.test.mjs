import test from 'node:test';
import assert from 'node:assert/strict';
import {cartSummary,normalizeTiendanubeCheckout} from '../lib/abandoned-carts.ts';
import {registerHooks} from 'node:module';

// order-customer importa otros archivos de lib sin extensión, como lo resuelve Next.js.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

test('a Tiendanube checkout is stored without any contact data',()=>{
  const cart=normalizeTiendanubeCheckout({id:77,created_at:'2026-10-10T12:00:00+0000',completed_at:null,total:'15000.00',currency:'ARS',contact_email:'ana@example.com',contact_name:'Ana',contact_phone:'1155550000',abandoned_checkout_url:'https://tienda.com/checkout/v3/abc',
    products:[{name:'Remera',quantity:2,price:'5000',product_id:1,variant_id:11},{name:{es:'Gorra'},quantity:1,price:'5000',product_id:2,variant_id:21}]});
  assert.deepEqual(Object.keys(cart).sort(),['completedAt','createdAt','currency','externalId','items','total','units']);
  assert.ok(!JSON.stringify(cart).includes('ana@example.com')&&!JSON.stringify(cart).includes('1155550000')&&!JSON.stringify(cart).includes('checkout/v3'));
  assert.equal(cart.total,15000);assert.equal(cart.units,3);assert.equal(cart.items[1].name,'Gorra');
  assert.equal(normalizeTiendanubeCheckout({created_at:'2026-10-10'}),null);
});

test('the summary counts open carts, money left behind, the abandonment rate and the most abandoned products',()=>{
  const cart=(id,date,total,items,completedAt=null)=>({externalId:id,createdAt:date,completedAt,total,currency:'ARS',units:items.reduce((sum,item)=>sum+item.quantity,0),items});
  const remera={name:'Remera',quantity:1,price:5000,productId:'1',variantId:'11'};
  const gorra={name:'Gorra',quantity:2,price:2000,productId:'2',variantId:'21'};
  const summary=cartSummary([
    cart('a','2026-10-10T12:00:00Z',9000,[remera,gorra]),
    cart('b','2026-10-10T18:00:00Z',5000,[remera]),
    cart('c','2026-10-11T09:00:00Z',4000,[gorra],'2026-10-11T10:00:00Z'),
  ],6);
  assert.deepEqual([summary.count,summary.value,summary.average,summary.recovered],[2,14000,7000,1]);
  assert.equal(summary.rate,.25);
  assert.equal(summary.topProducts[0].name,'Remera');assert.equal(summary.topProducts[0].carts,2);
  // Cada día separa lo que quedó sin comprar de lo que se compró después.
  assert.deepEqual(summary.daily,[{date:'2026-10-10',carts:2,value:14000,recoveredCarts:0,recovered:0},{date:'2026-10-11',carts:0,value:0,recoveredCarts:1,recovered:4000}]);
  // Los importes por producto suman lo mismo que el total de los carritos (con descuentos).
  assert.equal(Math.round(summary.topProducts.reduce((sum,row)=>sum+row.value,0)),summary.value);
});

test('the contact for recovering a cart and a ready WhatsApp message',async()=>{
  const {checkoutContact,whatsappLink,recoveryMessage}=await import('../lib/abandoned-carts.ts');
  assert.deepEqual(checkoutContact({contact_name:'Ana Pérez',contact_email:'ana@example.com',contact_phone:'011 15-5555-0000',abandoned_checkout_url:'https://tienda.com/checkout/v3/abc'}),{name:'Ana Pérez',email:'ana@example.com',phone:'011 15-5555-0000',recoveryUrl:'https://tienda.com/checkout/v3/abc'});
  assert.equal(checkoutContact({abandoned_checkout_url:'javascript:alert(1)'}),null);
  assert.equal(whatsappLink('11 5555 0000','hola'),'https://wa.me/5491155550000?text=hola');
  assert.equal(whatsappLink('+54 11 5555 0000','hola'),'https://wa.me/5491155550000?text=hola');
  assert.equal(whatsappLink('011 15-5555-0000','hola'),'https://wa.me/5491155550000?text=hola');
  assert.equal(whatsappLink('0351 15 555-0000','hola'),'https://wa.me/5493515550000?text=hola');
  assert.equal(whatsappLink('123',''),null);
  assert.match(recoveryMessage('Naturae','Ana Pérez','https://t.co/x'),/^¡Hola Ana! Te escribimos de Naturae\..*https:\/\/t\.co\/x/);
});

test('contacted carts go last, and a later payment counts as recovered after the message',()=>{
  const base={currency:'ARS',units:1,items:[]};
  const summary=cartSummary([
    {...base,externalId:'a',createdAt:'2026-10-10T10:00:00Z',completedAt:null,total:1000,contactedAt:'2026-10-10T12:00:00Z',contactedBy:'Santi',contactedVia:'whatsapp'},
    {...base,externalId:'b',createdAt:'2026-10-09T10:00:00Z',completedAt:null,total:2000},
    {...base,externalId:'c',createdAt:'2026-10-08T10:00:00Z',completedAt:'2026-10-08T20:00:00Z',total:3000,contactedAt:'2026-10-08T12:00:00Z'},
  ],10);
  assert.deepEqual(summary.recent.map(cart=>cart.externalId),['b','a']);
  // contacted: solo los que todavía no compraron (c compró después del mensaje y va en recoveredAfterContact).
  assert.deepEqual([summary.contacted,summary.pendingContact,summary.recoveredAfterContact,summary.recoveredValue],[1,1,1,3000]);
  assert.equal(summary.contacted+summary.pendingContact,summary.count,'contactados + por contactar = carritos sin comprar');
});

const recoveryOrder=(id,date,total,items,contactKeys=[],provider='tiendanube')=>({id,number:id,provider,createdAt:date,total,contactKeys,items});
const bag={name:'Desodorante Deos',quantity:2,price:46749,productId:'10',variantId:'101'};
const openCart=(id,date,total,items,extra={})=>({externalId:id,createdAt:date,completedAt:null,total,currency:'ARS',units:items.reduce((sum,item)=>sum+item.quantity,0),items,...extra});

test('a cart counts as bought when the same person pays within 7 days, or an order has the same amount and product',async()=>{
  const {matchRecoveredCarts}=await import('../lib/abandoned-carts.ts');
  const carts=[
    openCart('a','2026-12-18T10:00:00Z',93498,[bag],{contactKeys:['k-ana']}),
    openCart('b','2026-12-02T10:00:00Z',93498,[bag]),
    openCart('c','2026-11-22T10:00:00Z',123748,[bag]),
    openCart('d','2026-12-01T10:00:00Z',50000,[bag]),
    openCart('e','2026-11-01T10:00:00Z',93498,[bag]),
    openCart('f','2026-12-10T10:00:00Z',93498,[bag],{completedAt:'2026-12-10T12:00:00Z'}),
  ];
  const orders=[
    recoveryOrder('578','2026-12-19T09:00:00Z',90000,[{productId:'99',variantId:null,name:'Otra cosa'}],['k-ana']),
    recoveryOrder('551','2026-12-02T15:00:00Z',93498,[{productId:'10',variantId:'101',name:'Desodorante Deos'}]),
    recoveryOrder('541','2026-11-22T11:00:00Z',123748,[{productId:null,variantId:null,name:'desodorante  DEOS'}]),
    recoveryOrder('560','2026-12-03T10:00:00Z',50000,[{productId:'77',variantId:null,name:'Remera'}]),
    recoveryOrder('520','2026-11-09T11:00:00Z',93498,[{productId:'10',variantId:'101',name:'Desodorante Deos'}]),
  ];
  const found=matchRecoveredCarts(carts,orders);
  assert.deepEqual(found.get('a'),{orderId:'578',orderNumber:'578',paidAt:'2026-12-19T09:00:00Z',amount:90000,how:'contact'},'same person, even with a different amount');
  assert.equal(found.get('b').how,'amount');assert.equal(found.get('b').orderId,'551');
  assert.equal(found.get('c').orderId,'541','product matched by name, ignoring case, accents and spaces');
  assert.equal(found.has('d'),false,'same amount but no product in common');
  assert.equal(found.has('e'),false,'paid more than 7 days later');
  assert.equal(found.get('f').how,'platform');
  // Una orden cierra un solo carrito por monto: el más cercano antes de pagar.
  const twice=matchRecoveredCarts([openCart('x','2026-12-01T10:00:00Z',93498,[bag]),openCart('y','2026-12-02T09:00:00Z',93498,[bag])],[orders[1]]);
  assert.deepEqual([...twice.keys()],['y']);
  // Un carrito de Shopify solo se cruza con órdenes de Shopify.
  assert.equal(matchRecoveredCarts([openCart('sh1','2026-12-02T10:00:00Z',93498,[bag])],[orders[1]]).size,0);
});

test('bought carts leave the abandoned money and the rate, and are split into bought alone and after the message',async()=>{
  const {cartSummary,recoveryLabel}=await import('../lib/abandoned-carts.ts');
  const summary=cartSummary([
    openCart('a','2026-12-18T10:00:00Z',93498,[bag],{recovery:{orderId:'578',orderNumber:'578',paidAt:'2026-12-19T09:00:00Z',amount:93498,how:'amount'}}),
    openCart('b','2026-12-17T10:00:00Z',60000,[bag],{contactedAt:'2026-12-17T12:00:00Z',recovery:{orderId:'580',orderNumber:'580',paidAt:'2026-12-18T09:00:00Z',amount:60000,how:'contact'}}),
    openCart('c','2026-12-17T08:00:00Z',60000,[bag],{recovery:{orderId:'580',orderNumber:'580',paidAt:'2026-12-18T09:00:00Z',amount:60000,how:'contact'}}),
    openCart('d','2026-12-16T10:00:00Z',50000,[bag]),
  ],9);
  assert.deepEqual([summary.count,summary.value,summary.recovered,summary.recoveredAlone,summary.recoveredAfterContact],[1,50000,3,2,1]);
  assert.equal(summary.recoveredValue,153498,'order 580 closed two carts of the same person: counted once');
  assert.equal(summary.recoveredAfterContactValue,60000);
  assert.equal(summary.rate,1/10,'1 open cart against 9 paid orders');
  assert.deepEqual(summary.recent.map(cart=>cart.externalId),['d']);
  assert.deepEqual(summary.bought.map(cart=>cart.externalId),['a','b','c']);
  assert.equal(recoveryLabel('2026-12-18T10:00:00Z',summary.bought[0].recovery),'Pagó la orden #578 al día siguiente');
  assert.equal(recoveryLabel('2026-12-02T10:00:00Z',{orderId:'551',orderNumber:'551',paidAt:'2026-12-02T23:30:00Z',amount:1,how:'amount'}),'Pagó la orden #551 el mismo día','11:30 p. m. in UTC is still the same day in Argentina');
  assert.equal(recoveryLabel('2026-12-02T10:00:00Z',{orderId:null,orderNumber:null,paidAt:'2026-12-05T10:00:00Z',amount:1,how:'platform'}),'Compró a los 3 días');
});

test('carts to contact are grouped by age, and the message is editable with an optional coupon',async()=>{
  const {cartAgeGroup,fillRecoveryTemplate,DEFAULT_RECOVERY_TEMPLATE,shortName}=await import('../lib/abandoned-carts.ts');
  const now=Date.parse('2026-12-20T16:00:00Z');
  assert.equal(cartAgeGroup('2026-12-20T07:38:00Z',now),'hoy');
  assert.equal(cartAgeGroup('2026-12-15T10:00:00Z',now),'semana');
  assert.equal(cartAgeGroup('2026-12-14T15:00:00Z',now),'semana','6 days');
  assert.equal(cartAgeGroup('2026-12-13T15:00:00Z',now),'viejos','more than 7 days');
  assert.equal(cartAgeGroup('2026-12-01T10:00:00Z',now),'viejos');
  assert.equal(fillRecoveryTemplate(DEFAULT_RECOVERY_TEMPLATE,{name:'Maira Rodríguez',product:'Desodorante Deos',link:'https://tienda.com/c/1',store:'Naturae'}),'¡Hola Maira! Vi que te quedó Desodorante Deos en el carrito de Naturae. ¿Te ayudo a terminar la compra? https://tienda.com/c/1');
  assert.equal(fillRecoveryTemplate(DEFAULT_RECOVERY_TEMPLATE,{name:null,product:null,link:null,store:'Naturae',coupon:{code:'VUELVE10',percent:10}}),'¡Hola! Vi que te quedó tus productos en el carrito de Naturae. ¿Te ayudo a terminar la compra? Te dejo un 10 % de descuento con el código VUELVE10.');
  assert.equal(fillRecoveryTemplate('Hola {nombre}',{name:'Ana',product:null,link:null,store:'X',coupon:{code:'  ',percent:10}}),'Hola Ana','an empty coupon code adds nothing');
  assert.equal(shortName('Maira Rodríguez'),'Maira R.');assert.equal(shortName('Patricia R. D. C.'),'Patricia R. D. C.');assert.equal(shortName(''),null);
});

test('contact codes: same email or phone gives the same code, never the email itself',async()=>{
  const {contactKeys}=await import('../lib/order-customer.ts');
  const saved=process.env.TOKEN_ENCRYPTION_KEY;
  process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,9).toString('base64');
  const order=contactKeys('Ana@Example.com ',['+54 9 11 5555-0000']);
  const cart=contactKeys('ana@example.com',['011 15-5555-0000']);
  assert.deepEqual(order,cart);
  assert.equal(order.split(' ').length,2);
  assert.ok(!order.includes('ana')&&!order.includes('5555'));
  assert.equal(contactKeys(null,[null,'123']),null);
  // Es un HMAC con la clave del servidor: no es el SHA-256 simple (se podría revertir probando teléfonos).
  const {createHash}=await import('node:crypto');
  assert.ok(!order.split(' ').includes(createHash('sha256').update('contact-phone:1155550000').digest('hex').slice(0,24)));
  assert.ok(!order.split(' ').includes(createHash('sha256').update('contact-email:ana@example.com').digest('hex').slice(0,24)));
  // Otra clave da otros códigos; sin clave no se calcula nada.
  process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,8).toString('base64');
  assert.notEqual(contactKeys('ana@example.com',[]),order.split(' ')[0]);
  delete process.env.TOKEN_ENCRYPTION_KEY;
  assert.equal(contactKeys('ana@example.com',['011 15-5555-0000']),null);
  if(saved!==undefined)process.env.TOKEN_ENCRYPTION_KEY=saved;
});

test('the "bought later" bars add up to the legend: what was paid, once per order',async()=>{
  const {cartSummary}=await import('../lib/abandoned-carts.ts');
  const summary=cartSummary([
    // Carrito de $ 50.000 cerrado por la misma persona con una orden de $ 30.000.
    openCart('a','2026-12-10T10:00:00Z',50000,[bag],{recovery:{orderId:'600',orderNumber:'600',paidAt:'2026-12-11T09:00:00Z',amount:30000,how:'contact'}}),
    // Una orden que cerró dos carritos de la misma persona (días distintos): va una vez, en el primero.
    openCart('b','2026-12-12T10:00:00Z',60000,[bag],{recovery:{orderId:'601',orderNumber:'601',paidAt:'2026-12-14T09:00:00Z',amount:60000,how:'contact'}}),
    openCart('c','2026-12-13T10:00:00Z',60000,[bag],{recovery:{orderId:'601',orderNumber:'601',paidAt:'2026-12-14T09:00:00Z',amount:60000,how:'contact'}}),
    openCart('d','2026-12-13T12:00:00Z',20000,[bag]),
  ],5);
  assert.equal(summary.recoveredValue,90000);
  assert.equal(summary.daily.reduce((sum,day)=>sum+day.recovered,0),summary.recoveredValue);
  assert.deepEqual(summary.daily.map(day=>[day.date,day.recoveredCarts,day.recovered,day.value]),[['2026-12-10',1,30000,0],['2026-12-12',1,60000,0],['2026-12-13',1,0,20000]]);
});

test('matching with many carts and orders gives the same result as checking every order, and fast',async()=>{
  const {matchRecoveredCarts,RECOVERY_DAYS}=await import('../lib/abandoned-carts.ts');
  // Regla de antes, orden por orden (para comparar).
  const slow=(carts,orders)=>{
    const result=new Map(),used=new Set(),key=order=>order.provider+':'+order.id,sorted=[...orders].sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
    const provider=cart=>cart.externalId.startsWith('sh')?'shopify':'tiendanube',plain=value=>value.toLocaleLowerCase('es-AR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim();
    const inWindow=(cart,order)=>{const start=Date.parse(cart.createdAt),paid=Date.parse(order.createdAt);return order.provider===provider(cart)&&paid>=start&&paid<=start+RECOVERY_DAYS*864e5;};
    for(const cart of carts)if(cart.completedAt)result.set(cart.externalId,{orderId:null,orderNumber:null,paidAt:cart.completedAt,amount:cart.total,how:'platform'});
    const open=carts.filter(cart=>!cart.completedAt).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
    for(const cart of open){const keys=new Set(cart.contactKeys||[]);if(!keys.size)continue;const order=sorted.find(order=>inWindow(cart,order)&&order.contactKeys.some(k=>keys.has(k)));if(order){used.add(key(order));result.set(cart.externalId,{orderId:order.id,orderNumber:order.number,paidAt:order.createdAt,amount:order.total,how:'contact'});}}
    for(const cart of open){if(result.has(cart.externalId))continue;const products=new Set(cart.items.flatMap(item=>[item.productId&&'p:'+item.productId,item.variantId&&'v:'+item.variantId,'n:'+plain(item.name)].filter(Boolean)));
      const order=sorted.find(order=>!used.has(key(order))&&inWindow(cart,order)&&Math.abs(order.total-cart.total)<=1&&order.items.some(item=>(item.productId&&products.has('p:'+item.productId))||(item.variantId&&products.has('v:'+item.variantId))||(item.name&&products.has('n:'+plain(item.name)))));
      if(order){used.add(key(order));result.set(cart.externalId,{orderId:order.id,orderNumber:order.number,paidAt:order.createdAt,amount:order.total,how:'amount'});}}
    return result;
  };
  let seed=7;const random=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
  const at=day=>new Date(Date.UTC(2026,0,1)+day*864e5).toISOString().replace('.000','');
  const item=()=>{const id=String(1+Math.floor(random()*30));return {name:'Producto '+id,quantity:1,price:1000,productId:id,variantId:null};};
  const carts=Array.from({length:3000},(_,index)=>openCart((random()<0.1?'sh':'')+'c'+index,at(random()*360),1000*(1+Math.floor(random()*20))+(random()<0.2?0.6:0),[item()],{contactKeys:random()<0.5?['k'+Math.floor(random()*400)]:[],completedAt:random()<0.05?at(361):null}));
  const orders=Array.from({length:3000},(_,index)=>recoveryOrder('o'+index,at(random()*367),1000*(1+Math.floor(random()*20))+(random()<0.2?0.4:0),[{productId:null,variantId:null,name:'producto  '+(1+Math.floor(random()*30))}],random()<0.5?['k'+Math.floor(random()*400)]:[],random()<0.1?'shopify':'tiendanube'));
  const started=Date.now(),fast=matchRecoveredCarts(carts,orders),took=Date.now()-started;
  const expected=slow(carts,orders);
  assert.ok(expected.size>100,'the sample has matches by contact and by amount');
  assert.deepEqual(new Map([...fast].sort()),new Map([...expected].sort()));
  assert.ok(took<1500,'took '+took+' ms');
});
