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
  assert.deepEqual(Object.keys(cart).sort(),['completedAt','createdAt','currency','externalId','items','reached','shippingCost','shippingOption','total','units']);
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
  const {checkoutContact,whatsappLink}=await import('../lib/abandoned-carts.ts');
  assert.deepEqual(checkoutContact({contact_name:'Ana Pérez',contact_email:'ana@example.com',contact_phone:'011 15-5555-0000',abandoned_checkout_url:'https://tienda.com/checkout/v3/abc'}),{name:'Ana Pérez',email:'ana@example.com',phone:'011 15-5555-0000',recoveryUrl:'https://tienda.com/checkout/v3/abc'});
  assert.equal(checkoutContact({abandoned_checkout_url:'javascript:alert(1)'}),null);
  assert.equal(whatsappLink('11 5555 0000','hola'),'https://wa.me/5491155550000?text=hola');
  assert.equal(whatsappLink('+54 11 5555 0000','hola'),'https://wa.me/5491155550000?text=hola');
  assert.equal(whatsappLink('011 15-5555-0000','hola'),'https://wa.me/5491155550000?text=hola');
  assert.equal(whatsappLink('0351 15 555-0000','hola'),'https://wa.me/5493515550000?text=hola');
  assert.equal(whatsappLink('123',''),null);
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

const recoveryOrder=(id,date,total,contactKeys=[],extra={})=>({id,number:id,provider:'tiendanube',createdAt:date,total,contactKeys,paid:true,...extra});
const bag={name:'Desodorante Deos',quantity:2,price:46749,productId:'10',variantId:'101'};
const openCart=(id,date,total,items,extra={})=>({externalId:id,createdAt:date,completedAt:null,total,currency:'ARS',units:items.reduce((sum,item)=>sum+item.quantity,0),items,...extra});

test('how far the buyer got: contact data, shipping or payment',()=>{
  const step=extra=>{const cart=normalizeTiendanubeCheckout({id:1,created_at:'2026-12-10T12:00:00+0000',total:'100',currency:'ARS',products:[],...extra});return [cart.reached,cart.shippingOption,cart.shippingCost];};
  assert.deepEqual(step({}),[null,null,null],'the store says nothing: unknown, not "left their details"');
  assert.deepEqual(step({shipping_option:null,gateway:'not-provided',shipping_cost_customer:'0.00'}),['datos',null,null]);
  assert.deepEqual(step({shipping_option:'Correo Argentino',shipping_cost_customer:'7500.00'}),['envio','Correo Argentino',7500]);
  assert.deepEqual(step({shipping_option:{name:'Retiro'},gateway:'mercado-pago'}),['pago','Retiro',null]);
});

test('a cart counts as bought only when the same person pays, never because of the same amount',async()=>{
  const {matchRecoveredCarts}=await import('../lib/abandoned-carts.ts');
  const carts=[
    openCart('a','2026-12-18T10:00:00Z',93498,[bag],{contactKeys:['k-ana']}),
    openCart('b','2026-12-02T10:00:00Z',93498,[bag],{contactKeys:['k-bea']}),
    openCart('c','2026-11-01T10:00:00Z',1000,[bag],{contactKeys:['k-ceci']}),
    openCart('d','2026-11-01T10:00:00Z',1000,[bag],{contactKeys:['k-dani'],contactedAt:'2026-11-28T10:00:00Z'}),
    openCart('e','2026-12-05T10:00:00Z',1000,[bag],{contactKeys:['k-eva']}),
    openCart('f','2026-12-10T10:00:00Z',93498,[bag],{completedAt:'2026-12-10T12:00:00Z'}),
    openCart('g','2026-12-10T10:20:00Z',1000,[bag],{contactKeys:['k-gabi']}),
    openCart('h','2026-12-10T10:00:00Z',1000,[bag]),
    openCart('sh1','2026-12-18T10:00:00Z',1000,[bag],{contactKeys:['k-ana']}),
  ];
  const {bought,waiting}=matchRecoveredCarts(carts,[
    recoveryOrder('578','2026-12-19T09:00:00Z',90000,['k-ana']),
    recoveryOrder('551','2026-12-02T15:00:00Z',93498,['k-otra']),
    recoveryOrder('552','2026-12-05T10:00:00Z',1000,['k-ceci']),
    recoveryOrder('553','2026-12-08T10:00:00Z',1000,['k-dani']),
    recoveryOrder('554','2026-12-05T11:00:00Z',1000,['k-eva'],{paid:false}),
    recoveryOrder('555','2026-12-10T10:00:00Z',1000,['k-gabi']),
  ]);
  assert.deepEqual(bought.get('a'),{orderId:'578',orderNumber:'578',paidAt:'2026-12-19T09:00:00Z',amount:90000,how:'contact'},'same person, even with a different amount');
  assert.equal(bought.has('b'),false,'same amount, same product, another person');
  assert.equal(bought.has('c'),false,'34 days later');
  assert.equal(bought.get('d').orderId,'553','37 days after the cart, but 10 days after the message');
  assert.equal(bought.has('e'),false);assert.equal(waiting.get('e'),'554','the order exists and is not paid yet');
  assert.equal(bought.get('f').how,'platform');
  assert.equal(bought.get('g').orderId,'555','a second cart left open minutes after paying');
  assert.equal(bought.has('h'),false);
  assert.equal(bought.has('sh1'),false,'a Shopify cart is only matched with Shopify orders');
});

test('one row per person: the latest cart counts, and a new cart after the message goes back to the list',async()=>{
  const {cartPeople}=await import('../lib/abandoned-carts.ts');
  const people=cartPeople([
    openCart('a1','2026-12-15T10:00:00Z',5000,[bag],{contactKeys:['mail-a'],contactedAt:'2026-12-16T10:00:00Z',contactCount:1,contactedVia:'whatsapp'}),
    openCart('a2','2026-12-20T10:00:00Z',9000,[bag],{contactKeys:['mail-a','tel-a']}),
    openCart('b1','2026-12-10T10:00:00Z',1000,[bag],{contactKeys:['tel-b']}),
    openCart('b2','2026-12-11T10:00:00Z',2000,[bag],{contactKeys:['mail-b']}),
    openCart('b3','2026-12-09T10:00:00Z',3000,[bag],{contactKeys:['mail-b','tel-b'],contactedAt:'2026-12-12T10:00:00Z',contactCount:2}),
    openCart('c','2026-12-01T10:00:00Z',700,[bag]),openCart('d','2026-12-01T09:00:00Z',800,[bag]),
  ]);
  const by=id=>people.find(cart=>cart.externalId===id);
  assert.equal(people.length,4,'carts without contact are never joined');
  assert.deepEqual([by('a2').ids,by('a2').tries,by('a2').total,by('a2').contactedAt,by('a2').writtenBefore],[['a2','a1'],2,9000,null,'2026-12-16T10:00:00Z']);
  assert.deepEqual([by('b2').ids,by('b2').contactedAt,by('b2').contactCount],[['b2','b1','b3'],'2026-12-12T10:00:00Z',2],'joined through a third cart; written after the latest one');
});

test('new carts to warn about: last 48 hours, reachable, not written and without an order',async()=>{
  const {newCarts}=await import('../lib/abandoned-carts.ts'),now=Date.parse('2026-12-20T12:00:00Z');
  const list=newCarts([
    openCart('ok','2026-12-19T10:00:00Z',1,[bag],{canContact:true}),openCart('old','2026-12-18T10:00:00Z',1,[bag],{canContact:true}),
    openCart('nocontact','2026-12-19T10:00:00Z',1,[bag],{canContact:false}),openCart('written','2026-12-19T10:00:00Z',1,[bag],{contactedAt:'2026-12-19T12:00:00Z'}),
    openCart('order','2026-12-19T10:00:00Z',1,[bag],{waitingOrder:'600'}),openCart('bought','2026-12-19T10:00:00Z',1,[bag],{completedAt:'2026-12-19T11:00:00Z'}),
  ],now);
  assert.deepEqual(list.map(cart=>cart.externalId),['ok']);
});

test('what is left if the cart is recovered, with and without a coupon, and what is out of stock',async()=>{
  const {cartNumbers,cartProfit,cartOutOfStock}=await import('../lib/cart-profit.ts');
  const channel={provider:'tiendanube',label:'Tiendanube',orders:10,revenue:100000,netRevenue:100000,profit:0,aov:10000,costCoverage:true,completeOrders:10,pendingOrders:0,commissions:10000,taxes:5000,additional:0,shipping:20000};
  const product=(id,cost,stock)=>({provider:'tiendanube',external_variant_id:id,effective_cost:cost,stock});
  const numbers=cartNumbers([channel],[product('101',10000,1),product('7',0,null)]),cart=openCart('a','2026-12-18T10:00:00Z',100000,[bag]);
  const rates=numbers.rates.get('tiendanube'),expected=share=>100000*share*(1-rates.commissionRate-rates.taxRate-rates.otherRate)-rates.shippingPerOrder-20000;
  assert.ok(rates.commissionRate>0&&rates.shippingPerOrder>0);
  assert.equal(Math.round(cartProfit(cart,numbers)),Math.round(expected(1)));
  assert.equal(Math.round(cartProfit(cart,numbers,10)),Math.round(expected(.9)));
  assert.equal(cartProfit(openCart('b','2026-12-18T10:00:00Z',1,[{...bag,variantId:'7'}]),numbers),null,'without a cost there is no profit');
  assert.equal(cartProfit(openCart('sh1','2026-12-18T10:00:00Z',1,[bag]),numbers),null);
  assert.deepEqual(cartOutOfStock(cart,numbers),['Desodorante Deos'],'2 wanted, 1 left');
  assert.deepEqual(cartOutOfStock(openCart('b','2026-12-18T10:00:00Z',1,[{...bag,variantId:'7'}]),numbers),[],'stock not tracked');
});

test('the messages of the store are cleaned before saving',async()=>{
  const {cleanCartMessages,DEFAULT_CART_MESSAGES}=await import('../lib/cart-messages.ts');
  assert.deepEqual(cleanCartMessages(null),DEFAULT_CART_MESSAGES);
  const saved=cleanCartMessages({first:'x'.repeat(900),second:'  ',coupon:{on:true,code:' VUELVE ',percent:150}});
  assert.equal(saved.first.length,600);assert.equal(saved.second,DEFAULT_CART_MESSAGES.second);assert.deepEqual(saved.coupon,{on:true,code:'VUELVE',percent:90});
});

test('bought carts leave the abandoned money and the rate, and are split into bought alone and after the message',async()=>{
  const {cartSummary,recoveryLabel}=await import('../lib/abandoned-carts.ts');
  const summary=cartSummary([
    openCart('a','2026-12-18T10:00:00Z',93498,[bag],{recovery:{orderId:'578',orderNumber:'578',paidAt:'2026-12-19T09:00:00Z',amount:93498,how:'contact'}}),
    openCart('b','2026-12-17T10:00:00Z',60000,[bag],{contactedAt:'2026-12-17T12:00:00Z',recovery:{orderId:'580',orderNumber:'580',paidAt:'2026-12-18T09:00:00Z',amount:60000,how:'contact'}}),
    openCart('c','2026-12-17T08:00:00Z',60000,[bag],{recovery:{orderId:'580',orderNumber:'580',paidAt:'2026-12-18T09:00:00Z',amount:60000,how:'contact'}}),
    openCart('d','2026-12-16T10:00:00Z',50000,[bag]),
  ],9);
  assert.deepEqual([summary.count,summary.value,summary.recovered,summary.recoveredAlone,summary.recoveredAfterContact],[1,50000,2,1,1],'two purchases: order 580 closed two carts of the same person');
  assert.equal(summary.recoveredValue,153498,'order 580 closed two carts of the same person: counted once');
  assert.equal(summary.recoveredAfterContactValue,60000);
  assert.equal(summary.rate,1/10,'1 open cart against 9 paid orders');
  assert.deepEqual(summary.recent.map(cart=>cart.externalId),['d']);
  assert.deepEqual(summary.bought.map(cart=>cart.externalId),['a','c']);
  assert.deepEqual(summary.bought.map(cart=>cart.byMessage),[false,true]);
  assert.equal(recoveryLabel('2026-12-18T10:00:00Z',summary.bought[0].recovery),'Pagó la orden #578 al día siguiente');
  assert.equal(recoveryLabel('2026-12-02T10:00:00Z',{orderId:'551',orderNumber:'551',paidAt:'2026-12-02T23:30:00Z',amount:1,how:'contact'}),'Pagó la orden #551 el mismo día','11:30 p. m. in UTC is still the same day in Argentina');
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
  assert.deepEqual(summary.daily.map(day=>[day.date,day.recoveredCarts,day.recovered,day.value]),[['2026-12-10',1,30000,0],['2026-12-12',1,60000,0],['2026-12-13',0,0,20000]]);
});

test('matching many carts and orders is fast',async()=>{
  const {matchRecoveredCarts,cartSummary}=await import('../lib/abandoned-carts.ts');
  const at=index=>new Date(Date.UTC(2026,0,1)+index*36e5).toISOString();
  const carts=Array.from({length:5000},(_,index)=>openCart('c'+index,at(index),1000,[bag],{contactKeys:['k'+index%1700]}));
  const orders=Array.from({length:20000},(_,index)=>recoveryOrder('o'+index,at(index/4),1000,['k'+index%1900]));
  const started=Date.now(),{bought}=matchRecoveredCarts(carts,orders),summary=cartSummary(carts.map(cart=>({...cart,recovery:bought.get(cart.externalId)||null})),20000),took=Date.now()-started;
  assert.ok(bought.size>100&&summary.recovered>100);
  assert.ok(took<1500,'took '+took+' ms');
});
