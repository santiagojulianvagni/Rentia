// Conexión con Shopify de punta a punta: base Postgres en memoria con las migraciones reales y
// respuestas sintéticas de Shopify. Sin red, sin tiendas reales y sin cambios en ninguna tienda.
const assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {createPostgres,createLoader}=require('./lib/harness.cjs');
const SECRET='shopify-fixture-secret';
const env={SHOPIFY_CLIENT_ID:'fixture-client',SHOPIFY_CLIENT_SECRET:SECRET,TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),RENTIA_PUBLIC_ORIGIN:'https://fixture.example.invalid'};
let user={id:'store-a',role:'owner',clerkUserId:'fixture-owner'};
const redirect=(url,status=307)=>new Response(null,{status,headers:{location:String(url)}});
// Clerk (inicio de sesión) simulado: usuarios, equipos y pases de un solo uso.
const clerk={users:[],orgs:[],tickets:[],existingEmails:new Set()};
const clerkClient=async()=>({
  users:{getUserList:async({emailAddress})=>{const hit=clerk.existingEmails.has(emailAddress[0]);return {data:hit?[{id:'clerk-existing'}]:[],totalCount:hit?1:0};},createUser:async params=>{const created={id:'clerk-new-'+(clerk.users.length+1),...params};clerk.users.push(created);return created;},deleteUser:async()=>undefined},
  organizations:{createOrganization:async params=>{const org={id:'org-'+(clerk.orgs.length+1),...params};clerk.orgs.push(org);return org;},deleteOrganization:async()=>undefined},
  signInTokens:{createSignInToken:async({userId,expiresInSeconds})=>{assert.ok(expiresInSeconds<=300,'el pase vence en minutos');clerk.tickets.push(userId);return {token:'ticket-'+userId};}},
});
const load=createLoader({env,session:{getRentiaUser:async()=>user,canManageRentia:v=>['owner','admin'].includes(v.role)},nextServer:{NextResponse:{json:Response.json,redirect}},extra:specifier=>specifier==='@clerk/nextjs/server'?{clerkClient,auth:async()=>({}),currentUser:async()=>null}:undefined});
let ownerEmail='store-a@example.invalid';
const core=load('lib/shopify-core.ts');
const client=load('db/client.ts'),database=load('db/database.ts'),shopify=load('lib/shopify.ts'),billing=load('lib/shopify-billing.ts'),plans=load('lib/plans.ts');
const start=load('app/api/integrations/shopify/start/route.ts'),callback=load('app/api/integrations/shopify/callback/route.ts');
const webhook=load('app/api/webhooks/shopify/route.ts'),claim=load('app/api/integrations/tiendanube/claim/route.ts'),status=load('app/api/integrations/shopify/status/route.ts');

const SHOP='casa-norte.myshopify.com';
const money=amount=>({shopMoney:{amount:String(amount)}});
const product={id:'gid://shopify/Product/11',legacyResourceId:'11',title:'Remera lisa',status:'ACTIVE',productType:'Remeras',createdAt:'2026-10-01T10:00:00Z',updatedAt:'2026-12-01T10:00:00Z',featuredMedia:{preview:{image:{url:'https://cdn.shopify.com/s/remera.jpg'}}},variants:{nodes:[{id:'gid://shopify/ProductVariant/111',legacyResourceId:'111',sku:'REM-M',price:'20000.00',inventoryQuantity:7,inventoryItem:{tracked:true,unitCost:{amount:'8000.0'}}}]}};
const order=(id,extra={})=>({id:`gid://shopify/Order/${id}`,legacyResourceId:String(id),name:`#${id}`,createdAt:'2026-12-05T15:00:00Z',updatedAt:'2026-12-05T15:00:00Z',cancelledAt:null,closed:false,displayFinancialStatus:'PAID',displayFulfillmentStatus:'UNFULFILLED',currencyCode:'ARS',paymentGatewayNames:['mercado_pago'],sourceName:'web',currentTotalPriceSet:money(43000),currentSubtotalPriceSet:money(40000),currentTotalDiscountsSet:money(0),customer:{id:'gid://shopify/Customer/9',legacyResourceId:'9'},shippingAddress:{province:'BUENOS AIRES',city:'la plata'},shippingLine:{title:'Andreani'},customerJourneySummary:{lastVisit:{landingPage:'https://casa-norte.example/products/remera?utm_source=facebook&utm_campaign=verano&fbclid=abc',utmParameters:{source:'facebook',campaign:'verano'}},firstVisit:null},lineItems:{nodes:[{id:`gid://shopify/LineItem/${id}1`,name:'Remera lisa - M',sku:'REM-M',quantity:2,currentQuantity:2,variant:{id:'gid://shopify/ProductVariant/111',legacyResourceId:'111'},product:{id:'gid://shopify/Product/11',legacyResourceId:'11'},originalUnitPriceSet:money(20000)}]},...extra});
const requests=[],refreshes=[];let ordersSeen=0;
let liveOrder=order(1002);
// Una venta traída de otra plataforma: Shopify la crea hoy pero la fecha real es processedAt.
assert.equal(core.normalizeShopifyOrder(order(1009,{createdAt:'2026-12-10T12:00:00Z',processedAt:'2026-03-02T15:00:00Z'}),new Map()).createdAt,'2026-03-02T15:00:00Z');
assert.equal(core.normalizeShopifyOrder(order(1010),new Map()).createdAt,'2026-12-05T15:00:00Z');
let chargeStatus='PENDING';const charges=[];let chargeSeq=55;const chargeStatuses={};
const chargeState=id=>id.endsWith('/55')?chargeStatus:chargeStatuses[id];
globalThis.fetch=async(input,options={})=>{
  const url=new URL(String(input));
  assert.equal(url.hostname,SHOP,'solo habla con la tienda conectada');
  requests.push(url.pathname);
  if(url.pathname==='/admin/oauth/access_token'){
    const body=JSON.parse(options.body);
    if(body.grant_type==='refresh_token'){refreshes.push(body.refresh_token);assert.equal(body.client_secret,SECRET);return Response.json({access_token:'shpat_synthetic',expires_in:3600,refresh_token:'refresh-2',refresh_token_expires_in:7776000});}
    assert.deepEqual([body.client_id,body.client_secret,body.code,body.expiring],['fixture-client',SECRET,'good-code',1],'pide un token que vence');
    return Response.json({access_token:'shpat_synthetic',scope:'read_orders,read_all_orders,read_products,read_inventory',expires_in:3600,refresh_token:'refresh-1',refresh_token_expires_in:7776000});
  }
  assert.match(url.pathname,/^\/admin\/api\/[\d-]+\/graphql\.json$/);
  assert.equal(options.headers['x-shopify-access-token'],'shpat_synthetic');
  const {query,variables}=JSON.parse(options.body);
  // Cobro de Rentia por Shopify: crear, consultar y cancelar la suscripción de la app.
  if(/RentiaDevStore/.test(query))return Response.json({data:{shop:{plan:{partnerDevelopment:true}}}});
  if(/mutation RentiaCharge\(/.test(query)){charges.push(variables);const n=chargeSeq++;chargeStatuses[`gid://shopify/AppSubscription/${n}`]='PENDING';return Response.json({data:{appSubscriptionCreate:{appSubscription:{id:`gid://shopify/AppSubscription/${n}`,status:'PENDING'},confirmationUrl:`https://${SHOP}/admin/charges/1/${n}/RecurringApplicationCharge/confirm`,userErrors:[]}}});}
  if(/RentiaChargeStatus/.test(query)){assert.ok(chargeState(variables.id),'cobro conocido');return Response.json({data:{node:{id:variables.id,status:chargeState(variables.id),currentPeriodEnd:'2027-01-11T00:00:00Z',test:true}}});}
  if(/RentiaChargeCancel/.test(query)){if(variables.id.endsWith('/55'))chargeStatus='CANCELLED';else chargeStatuses[variables.id]='CANCELLED';return Response.json({data:{appSubscriptionCancel:{appSubscription:{id:variables.id,status:'CANCELLED'},userErrors:[]}}});}
  // Fuera del cobro, solo lectura: la única escritura permitida es registrar los avisos de Rentia.
  if(/^\s*mutation/.test(query)){assert.match(query,/webhookSubscriptionCreate/);assert.equal(variables.subscription.uri,'https://fixture.example.invalid/api/webhooks/shopify');return Response.json({data:{webhookSubscriptionCreate:{webhookSubscription:{id:`gid://shopify/WebhookSubscription/${variables.topic}`},userErrors:[]}}});}
  if(/RentiaShopOwner/.test(query))return Response.json({data:{shop:{name:'Casa Norte',email:ownerEmail,shopOwnerName:'Martina García'}}});
  if(/RentiaShop/.test(query))return Response.json({data:{shop:{name:'Casa Norte',currencyCode:'ARS',myshopifyDomain:SHOP}}});
  if(/RentiaProducts/.test(query))return Response.json({data:{products:{pageInfo:{hasNextPage:false,endCursor:'p1'},nodes:[product]}}});
  if(/RentiaOrders/.test(query)){
    assert.doesNotMatch(query,/customer\{/,'no pide el cliente: sin permiso de clientes, Shopify lo niega');
    assert.match(variables.query,ordersSeen++<2?/^created_at:>=/:/^updated_at:>=/,'la primera importación (dos páginas) trae el historial; las siguientes, lo que cambió');
    // Dos páginas: se sigue el cursor hasta el final.
    if(!variables.after)return Response.json({data:{orders:{pageInfo:{hasNextPage:true,endCursor:'o1'},nodes:[order(1001,{displayFinancialStatus:'PARTIALLY_REFUNDED',currentTotalPriceSet:money(23000)})]}}});
    assert.equal(variables.after,'o1');
    return Response.json({data:{orders:{pageInfo:{hasNextPage:false,endCursor:'o2'},nodes:[liveOrder]}}});
  }
  if(/RentiaCheckouts/.test(query)){assert.doesNotMatch(query,/abandonedCheckoutUrl|email|phone/,'sin datos de contacto');return Response.json({data:{abandonedCheckouts:{pageInfo:{hasNextPage:false,endCursor:'c1'},nodes:[{id:'gid://shopify/AbandonedCheckout/77',createdAt:new Date().toISOString(),completedAt:null,totalPriceSet:{shopMoney:{amount:'40000.0',currencyCode:'ARS'}},lineItems:{nodes:[{title:'Remera lisa',quantity:2,variant:{id:'gid://shopify/ProductVariant/111',legacyResourceId:'111'},product:{id:'gid://shopify/Product/11',legacyResourceId:'11'},originalUnitPriceSet:money(20000)}]}}]}}});}
  if(/RentiaOrder\(/.test(query)){if(variables.id==='gid://shopify/Order/999')return Response.json({data:{order:null}});if(variables.id==='gid://shopify/Order/1003')return Response.json({data:{order:order(1003)}});assert.equal(variables.id,'gid://shopify/Order/1002');return Response.json({data:{order:liveOrder}});}
  return Response.json({errors:[{message:'unexpected'}]},{status:400});
};

const sign=params=>{const message=[...params.entries()].sort(([a],[b])=>a<b?-1:1).map(([k,v])=>`${k}=${v}`).join('&');params.set('hmac',createHmac('sha256',SECRET).update(message).digest('hex'));return params;};
const hook=(topic,body,secret=SECRET)=>{const raw=JSON.stringify(body);return webhook.POST(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/webhooks/shopify',{method:'POST',body:raw,headers:{'x-shopify-topic':topic,'x-shopify-shop-domain':SHOP,'x-shopify-webhook-id':`${topic}-${Math.random()}`,'x-shopify-hmac-sha256':createHmac('sha256',secret).update(raw).digest('base64')}}));};

async function main(){
  const sql=await createPostgres();client.setDatabase(sql.driver);
  const now=new Date().toISOString();
  for(const id of ['store-a','store-b'])await sql.run('INSERT INTO accounts(user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,id+'@example.invalid','Owner','Store',now,now,now);

  // 1. Sin la firma de Shopify no se acepta una tienda escrita a mano: se va a la tienda de apps.
  assert.equal((await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?shop=Casa-Norte'))).headers.get('location'),'https://apps.shopify.com/search?q=rentia','la instalación arranca en Shopify');
  // Con sesión en Rentia, instalar desde Shopify pide el permiso para esta cuenta.
  const started=await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:SHOP,timestamp:'0'}))));
  assert.equal(started.status,307);
  const authorize=new URL(started.headers.get('location'));
  assert.equal(authorize.origin,`https://${SHOP}`);
  assert.equal(authorize.searchParams.get('scope'),'read_orders,read_all_orders,read_products,read_inventory','solo permisos de lectura, con todo el historial de pedidos');
  assert.equal(authorize.searchParams.get('redirect_uri'),'https://fixture.example.invalid/api/integrations/shopify/callback');
  const state=authorize.searchParams.get('state');
  assert.match(started.headers.get('set-cookie'),new RegExp(`__Host-rentia_sh_state=${state};.*HttpOnly`));
  assert.equal((await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:'mi tienda.com',timestamp:'0'}))))).status,400);

  // 2. Vuelta de Shopify: firma inválida o de otro navegador → no se conecta.
  const back=(params,cookie=state)=>callback.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/callback?'+params,{headers:{cookie:`__Host-rentia_sh_state=${cookie}`}}));
  const forged=new URLSearchParams({code:'good-code',shop:SHOP,state,timestamp:'1',hmac:'0'.repeat(64)});
  assert.match((await back(forged)).headers.get('location'),/error=invalid_oauth/);
  assert.match((await back(sign(new URLSearchParams({code:'good-code',shop:SHOP,state,timestamp:'1'})),'f'.repeat(32))).headers.get('location'),/error=invalid_oauth/,'otro navegador');
  const done=await back(sign(new URLSearchParams({code:'good-code',shop:SHOP,state,timestamp:'1'})));
  assert.equal(done.headers.get('location'),'https://fixture.example.invalid/panel?section=integraciones&connected=shopify');
  const saved=(await sql.pg.query("SELECT user_id,external_store_id,encrypted_access_token,status FROM integrations WHERE provider='shopify'")).rows;
  assert.deepEqual(saved.map(row=>[row.user_id,row.external_store_id,row.status]),[['store-a',SHOP,'connected']]);
  assert.ok(!saved[0].encrypted_access_token.includes('shpat'),'el token se guarda cifrado');
  assert.equal(requests.filter(path=>path.endsWith('graphql.json')).length,8,'registra los 8 avisos');

  // 3. Importación: productos con costo y ventas (un reembolso parcial cuenta con el total neto).
  const result=await shopify.syncShopify('store-a');
  assert.deepEqual([result.pending,result.products,result.orders],[false,1,2]);
  const variant=(await sql.pg.query("SELECT sku,price,cost,stock FROM product_variants WHERE provider='shopify'")).rows[0];
  assert.deepEqual([variant.sku,Number(variant.price),Number(variant.cost),Number(variant.stock)],['REM-M',20000,8000,7]);
  const orders=(await sql.pg.query("SELECT external_order_id,order_number,payment_status,status,total,ship_province,ship_city,payment_method FROM orders WHERE provider='shopify' ORDER BY external_order_id")).rows;
  assert.deepEqual(orders.map(row=>[row.external_order_id,row.order_number,row.payment_status,row.status,Number(row.total),row.ship_province,row.ship_city,row.payment_method]),[['1001','1001','paid','open',23000,null,null,'mercado_pago'],['1002','1002','paid','open',43000,null,null,'mercado_pago']]);
  assert.equal((await sql.pg.query("SELECT landing_utm FROM orders WHERE provider='shopify' AND external_order_id='1002'")).rows[0].landing_utm,'utm_source=facebook&utm_campaign=verano&fbclid=1','campaña de origen de la venta');
  assert.equal(await shopify.syncShopifyCheckouts('store-a'),1);
  const cart=(await sql.pg.query("SELECT external_id,total,units,contact_encrypted FROM abandoned_checkouts WHERE provider='shopify'")).rows[0];
  assert.deepEqual([cart.external_id,Number(cart.total),Number(cart.units),cart.contact_encrypted],['sh77',40000,2,null]);
  const item=(await sql.pg.query("SELECT quantity,unit_price,unit_cost FROM order_items WHERE provider='shopify' AND external_order_id='1002'")).rows[0];
  assert.deepEqual([Number(item.quantity),Number(item.unit_price),Number(item.unit_cost)],[2,20000,8000],'el costo del producto llega a la venta');

  // El token vence en una hora: vencido, se renueva solo con el refresh token antes de consultar.
  await shopify.saveShopifyConnection('store-a',SHOP,{access:'shpat_synthetic',refresh:'refresh-1',expiresAt:new Date(Date.now()-1000).toISOString(),refreshExpiresAt:null},'read_orders');
  assert.equal((await shopify.syncShopify('store-a')).pending,false);
  assert.deepEqual(refreshes,['refresh-1']);

  // 4. Aviso de Shopify: la venta 1002 se canceló.
  liveOrder=order(1002,{cancelledAt:'2026-12-06T10:00:00Z',displayFinancialStatus:'VOIDED',updatedAt:'2026-12-06T10:00:00Z'});
  assert.equal((await hook('orders/updated',{id:1002},'wrong-secret')).status,401,'aviso sin firma válida');
  const updated=await hook('orders/updated',{id:1002});
  assert.equal(updated.status,200);
  assert.deepEqual(Object.values((await sql.pg.query("SELECT status,payment_status FROM orders WHERE provider='shopify' AND external_order_id='1002'")).rows[0]),['cancelled','voided']);

  // 5. Privacidad: borrar los datos de un comprador.
  const redacted=await hook('customers/redact',{shop_id:1,shop_domain:SHOP,customer:{id:9,email:'x@example.invalid'},orders_to_redact:[1001]});
  assert.equal(redacted.status,200);
  assert.equal((await sql.pg.query("SELECT kind FROM privacy_requests WHERE provider='shopify'")).rows[0].kind,'customers/redact');

  // 6. Estado para el panel y desinstalación desde Shopify.
  const view=await (await status.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/status'))).json();
  assert.deepEqual([view.available,view.connection.shop],[true,SHOP]);

  // Cobro mixto: con Shopify conectada, el plan se paga por Shopify en dólares.
  const sub=()=>sql.pg.query("SELECT plan_id,status,provider,provider_status,provider_amount,current_period_end,cancel_at_period_end FROM subscriptions WHERE user_id='store-a'").then(r=>r.rows[0]);
  await database.getOrCreateSubscription('store-a');
  assert.equal(billing.billingProviderFor(await sub(),true),'shopify');
  assert.equal(billing.billingProviderFor({provider:'mercadopago',provider_status:'authorized'},true),'mercadopago','una suscripción de Mercado Pago andando se respeta');
  assert.equal(billing.billingProviderFor(null,{connected:false,ever:true}),'shopify','desconectada desde el panel: la app sigue instalada y se cobra por Shopify');
  assert.equal(billing.billingProviderFor(null,{connected:false,ever:true,otherStore:true}),'mercadopago','sin Shopify y vendiendo por otro canal: Mercado Pago');
  // Sin ninguna tienda conectada no se ofrece cobro (ni Mercado Pago): primero se conecta una.
  assert.equal(billing.billingProviderFor(null,{connected:false}),'none');
  assert.equal(billing.billingProviderFor(null,{connected:false,otherStore:true}),'mercadopago');
  // La cuenta que llegó por Shopify paga por Shopify aunque la conexión ya no exista (por ejemplo, tras el borrado de datos de la tienda).
  assert.equal(billing.billingProviderFor(null,{connected:false,origin:true}),'shopify');
  assert.deepEqual(await billing.shopifyCheckoutAccess('store-a',{}),{enabled:true,testMode:true},'tienda de prueba: cobro de prueba');
  const checkout=await billing.createShopifyCheckout('store-a',{plan:plans.getPlan('growth'),cycle:'annual',returnUrl:'https://fixture.example.invalid/panel?section=plan&sh=volver',termsVersion:'t1'},{});
  assert.match(checkout.confirmationUrl,/^https:\/\/casa-norte\.myshopify\.com\/admin\/charges\//);
  assert.deepEqual([charges[0].test,charges[0].lineItems[0].plan.appRecurringPricingDetails.price,charges[0].lineItems[0].plan.appRecurringPricingDetails.interval],[true,{amount:390,currencyCode:'USD'},'ANNUAL'],'anual = 10 meses, en dólares');
  assert.ok(charges[0].trialDays>=13&&charges[0].trialDays<=14,'respeta los días de prueba que quedan');
  let row=await sub();
  assert.deepEqual([row.status,row.provider,row.provider_status,Number(row.provider_amount)],['trialing','shopify','pending',390],'pendiente hasta que la tienda lo aprueba');
  chargeStatus='ACTIVE';
  await billing.syncShopifyCharge('store-a','55');
  row=await sub();
  assert.deepEqual([row.plan_id,row.status,row.provider_status,row.current_period_end],['growth','active','authorized','2027-01-11T00:00:00Z']);
  // Cambio de plan con un plan pago vigente: queda pendiente y el plan actual sigue hasta que se aprueba.
  const change=await billing.createShopifyCheckout('store-a',{plan:plans.getPlan('pro'),cycle:'monthly',change:true,returnUrl:'https://fixture.example.invalid/panel?section=plan&sh=volver',termsVersion:'t2'},{});
  assert.match(change.confirmationUrl,/charges\/1\/56\//);
  assert.ok(!charges[1].trialDays,'un cambio de plan no vuelve a dar días de prueba');
  const plansNow=()=>sql.pg.query("SELECT plan_id,provider_status,provider_subscription_id,pending_plan_id,cancel_at_period_end FROM subscriptions WHERE user_id='store-a'").then(r=>r.rows[0]);
  assert.deepEqual(Object.values(await plansNow()),['growth','authorized','gid://shopify/AppSubscription/55','pro',false],'sigue en Growth mientras el cambio espera');
  // Shopify reemplaza el cobro: si el aviso de baja del anterior llega primero, no da de baja el plan.
  chargeStatuses['gid://shopify/AppSubscription/56']='ACTIVE';chargeStatus='CANCELLED';
  assert.equal((await hook('app_subscriptions/update',{app_subscription:{admin_graphql_api_id:'gid://shopify/AppSubscription/55',status:'CANCELLED'}})).status,200);
  assert.deepEqual(Object.values(await plansNow()),['pro','authorized','gid://shopify/AppSubscription/56',null,false],'el plan nuevo reemplaza al anterior');
  assert.equal((await hook('app_subscriptions/update',{app_subscription:{admin_graphql_api_id:'gid://shopify/AppSubscription/55',status:'CANCELLED'}})).status,200);
  assert.deepEqual(Object.values(await plansNow()),['pro','authorized','gid://shopify/AppSubscription/56',null,false],'el aviso tardío del cobro anterior no cambia nada');
  // Un cambio que la tienda rechaza se descarta sin tocar el plan vigente.
  await billing.createShopifyCheckout('store-a',{plan:plans.getPlan('scale'),cycle:'monthly',change:true,returnUrl:'https://fixture.example.invalid/x',termsVersion:'t2'},{});
  chargeStatuses['gid://shopify/AppSubscription/57']='DECLINED';
  await billing.syncShopifyCharge('store-a','57');
  assert.deepEqual(Object.values(await plansNow()),['pro','authorized','gid://shopify/AppSubscription/56',null,false],'cambio rechazado: todo sigue igual');
  // Aviso de Shopify: el cobro quedó congelado (la tienda no pagó su factura).
  chargeStatuses['gid://shopify/AppSubscription/56']='FROZEN';
  assert.equal((await hook('app_subscriptions/update',{app_subscription:{admin_graphql_api_id:'gid://shopify/AppSubscription/56',status:'FROZEN'}})).status,200);
  assert.deepEqual(Object.values(await sub()).slice(1,4),['past_due','shopify','paused']);
  // Órdenes que quedaron afuera por el límite del plan: con lugar en el plan se recuperan solas.
  const enforced=process.env.RENTIA_BILLING_ENFORCED;process.env.RENTIA_BILLING_ENFORCED='1';
  await sql.pg.query("INSERT INTO skipped_orders (user_id,provider,external_order_id,source_created_at,skipped_at) VALUES ('store-a','shopify','1003','2026-12-05T15:00:00Z','2026-12-05T15:00:00Z'),('store-a','shopify','999','2026-12-05T15:00:00Z','2026-12-05T15:00:00Z')");
  assert.equal(await shopify.recoverSkippedShopifyOrders('store-a'),1,'la orden que sigue en Shopify se recupera');
  assert.equal((await sql.pg.query("SELECT COUNT(*)::int AS n FROM orders WHERE provider='shopify' AND external_order_id='1003'")).rows[0].n,1);
  assert.equal((await sql.pg.query("SELECT COUNT(*)::int AS n FROM skipped_orders WHERE user_id='store-a'")).rows[0].n,0,'la que Shopify ya no tiene se olvida');
  if(enforced===undefined)delete process.env.RENTIA_BILLING_ENFORCED;else process.env.RENTIA_BILLING_ENFORCED=enforced;
  // Desinstalar la app cancela el cobro: el plan sigue hasta el final del período pagado.
  assert.equal((await hook('app/uninstalled',{id:1,domain:SHOP})).status,200);
  assert.equal((await sql.pg.query("SELECT status FROM integrations WHERE provider='shopify'")).rows[0].status,'disconnected');
  row=await sub();
  assert.deepEqual([row.provider_status,row.cancel_at_period_end],['cancelled',true]);

  // 7. Instalación desde la tienda de apps sin cuenta: queda en espera y se reclama al registrarse.
  // (Tienda que nunca estuvo en Rentia: se borra la conexión anterior de la prueba.)
  await sql.run("DELETE FROM integrations WHERE provider='shopify'");
  user=null;
  const install=await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:SHOP,timestamp:'2'}))));
  const installState=new URL(install.headers.get('location')).searchParams.get('state');
  const held=await back(sign(new URLSearchParams({code:'good-code',shop:SHOP,state:installState,timestamp:'3'})),installState);
  // El mail del dueño ya tiene cuenta en Rentia: no se entra solo, se pide ingresar.
  assert.equal(held.headers.get('location'),'https://fixture.example.invalid/ingresar?origen=shopify');
  assert.equal(clerk.users.length,0,'no crea otra cuenta con un mail que ya existe');
  const pending=(await sql.pg.query("SELECT provider,store_id,store_name FROM pending_installs")).rows[0];
  assert.deepEqual([pending.provider,pending.store_id,pending.store_name],['shopify',SHOP,'Casa Norte']);
  const cookie=held.headers.get('set-cookie').match(/__Host-rentia_tn_install=([^;]+)/)[1];
  user={id:'store-b',role:'owner',clerkUserId:'fixture-b'};
  const claimed=await claim.POST(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/tiendanube/claim',{method:'POST',headers:{cookie:`__Host-rentia_tn_install=${cookie}`,origin:env.RENTIA_PUBLIC_ORIGIN,'content-type':'application/json'},body:'{}'}));
  const claimBody=await claimed.json();
  assert.deepEqual([claimBody.claimed,claimBody.provider,claimBody.automatic],[true,'shopify',true]);
  assert.deepEqual((await sql.pg.query("SELECT user_id,status FROM integrations WHERE provider='shopify' AND user_id='store-b'")).rows,[{user_id:'store-b',status:'connected'}]);
  // 8. Abrir Rentia desde Shopify con la tienda ya conectada y sin sesión: pasa por el permiso
  // (ya aprobado) y entra directo a la cuenta que tiene la tienda, con un pase de un solo uso.
  await sql.run('INSERT INTO store_identity_links(store_user_id,clerk_organization_id,owner_clerk_user_id,created_at,updated_at) VALUES(?,?,?,?,?)','store-b','org-b','clerk-b',now,now);
  user=null;
  const reopen=await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:SHOP,timestamp:'4'}))));
  const reopenState=new URL(reopen.headers.get('location')).searchParams.get('state');
  assert.ok(reopenState,'pide el permiso de Shopify');
  const entered=await back(sign(new URLSearchParams({code:'good-code',shop:SHOP,state:reopenState,timestamp:'5'})),reopenState);
  const enteredUrl=new URL(entered.headers.get('location'));
  assert.equal(enteredUrl.pathname,'/ingresar/shopify');
  assert.equal(enteredUrl.search,'','el pase no viaja en la dirección que ve el servidor');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(enteredUrl.hash.slice(1))),{ticket:'ticket-clerk-b',next:'/panel'});
  // Con la sesión de esa cuenta ya abierta, va directo al panel.
  user={id:'store-b',role:'owner',clerkUserId:'clerk-b'};
  assert.equal((await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:SHOP,timestamp:'6'}))))).headers.get('location'),'https://fixture.example.invalid/panel');
  // Si la tienda tiene un permiso viejo (sin todo el historial), abrirla desde Shopify pasa por el permiso
  // para sumarlo y la vuelta queda en la misma cuenta.
  await sql.run("UPDATE integrations SET scopes='read_orders,read_products,read_inventory' WHERE provider='shopify' AND user_id='store-b'");
  const upgrade=await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:SHOP,timestamp:'61'}))));
  const upgradeState=new URL(upgrade.headers.get('location')).searchParams.get('state');
  assert.ok(upgradeState,'pide el permiso nuevo');
  assert.equal((await back(sign(new URLSearchParams({code:'good-code',shop:SHOP,state:upgradeState,timestamp:'62'})),upgradeState)).headers.get('location'),'https://fixture.example.invalid/panel?section=integraciones&connected=shopify');
  assert.equal((await sql.pg.query("SELECT scopes FROM integrations WHERE provider='shopify' AND user_id='store-b'")).rows[0].scopes,'read_orders,read_all_orders,read_products,read_inventory');
  // Un integrante sin permiso de administrar va directo a su panel aunque falte el permiso.
  await sql.run("UPDATE integrations SET scopes='read_orders' WHERE provider='shopify' AND user_id='store-b'");
  user={id:'store-b',role:'member',clerkUserId:'clerk-member'};
  assert.equal((await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:SHOP,timestamp:'63'}))))).headers.get('location'),'https://fixture.example.invalid/panel');
  await sql.run("UPDATE integrations SET scopes='read_orders,read_all_orders,read_products,read_inventory' WHERE provider='shopify' AND user_id='store-b'");
  // Con otra cuenta abierta no se conecta la tienda a esa cuenta: se abre la de la tienda.
  user={id:'store-a',role:'owner',clerkUserId:'fixture-owner'};
  const other=await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:SHOP,timestamp:'7'}))));
  const otherState=new URL(other.headers.get('location')).searchParams.get('state');
  const otherBack=await back(sign(new URLSearchParams({code:'good-code',shop:SHOP,state:otherState,timestamp:'8'})),otherState);
  assert.equal(new URL(otherBack.headers.get('location')).pathname,'/ingresar/shopify');
  assert.deepEqual((await sql.pg.query("SELECT user_id FROM integrations WHERE provider='shopify' AND status='connected'")).rows,[{user_id:'store-b'}]);

  // 9. Tienda nueva cuyo dueño no tiene cuenta: Rentia la crea sola y entra directo al panel.
  await sql.run("DELETE FROM integrations WHERE provider='shopify'");
  ownerEmail='Martina@Casanorte.example';user=null;
  const fresh=await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:SHOP,timestamp:'9'}))));
  const freshState=new URL(fresh.headers.get('location')).searchParams.get('state');
  const created=await back(sign(new URLSearchParams({code:'good-code',shop:SHOP,state:freshState,timestamp:'10'})),freshState);
  const createdUrl=new URL(created.headers.get('location'));
  assert.equal(createdUrl.pathname,'/ingresar/shopify');
  assert.deepEqual(clerk.users.map(u=>[u.emailAddress[0],u.firstName,u.lastName,u.skipPasswordRequirement]),[['martina@casanorte.example','Martina','García',true]]);
  const account=(await sql.pg.query("SELECT user_id,email,owner_name,store_name FROM accounts WHERE email='martina@casanorte.example'")).rows[0];
  assert.deepEqual([account.owner_name,account.store_name],['Martina García','Casa Norte']);
  assert.deepEqual((await sql.pg.query("SELECT user_id,status FROM integrations WHERE provider='shopify'")).rows,[{user_id:account.user_id,status:'connected'}],'la tienda queda conectada a la cuenta nueva');
  assert.equal((await sql.pg.query('SELECT primary_channel FROM store_settings WHERE user_id=$1',[account.user_id])).rows[0].primary_channel,'shopify','no vuelve a preguntar los canales');
  assert.equal((await database.getStoreIdentityByAccount(account.user_id)).owner_clerk_user_id,'clerk-new-1');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(createdUrl.hash.slice(1))),{ticket:'ticket-clerk-new-1',next:'/panel?section=integraciones&connected=shopify'});

  // 9b. Desinstala y vuelve a instalar: entra directo a la misma cuenta, sin pedir contraseña.
  await sql.run("UPDATE integrations SET status='disconnected' WHERE provider='shopify'");
  const again=await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:SHOP,timestamp:'13'}))));
  const againState=new URL(again.headers.get('location')).searchParams.get('state');
  const back2=new URL((await back(sign(new URLSearchParams({code:'good-code',shop:SHOP,state:againState,timestamp:'14'})),againState)).headers.get('location'));
  assert.equal(back2.pathname,'/ingresar/shopify');
  assert.equal(new URLSearchParams(back2.hash.slice(1)).get('ticket'),'ticket-clerk-new-1');
  assert.equal(clerk.users.length,1,'no crea otra cuenta');
  assert.deepEqual((await sql.pg.query("SELECT user_id,status FROM integrations WHERE provider='shopify'")).rows,[{user_id:account.user_id,status:'connected'}]);

  // 10. El mail existe en el inicio de sesión pero no en Rentia: tampoco entra solo.
  await sql.run("DELETE FROM integrations WHERE provider='shopify'");
  ownerEmail='ya-registrada@example.invalid';clerk.existingEmails.add(ownerEmail);
  const known=await start.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/integrations/shopify/start?'+sign(new URLSearchParams({shop:SHOP,timestamp:'11'}))));
  const knownState=new URL(known.headers.get('location')).searchParams.get('state');
  assert.equal((await back(sign(new URLSearchParams({code:'good-code',shop:SHOP,state:knownState,timestamp:'12'})),knownState)).headers.get('location'),'https://fixture.example.invalid/ingresar?origen=shopify');
  assert.equal(clerk.users.length,1);
  console.log('Shopify: conexión, importación, avisos, cobro, privacidad, instalación sin cuenta e ingreso directo OK');
}

main().catch(error=>{console.error(error);process.exit(1);});
