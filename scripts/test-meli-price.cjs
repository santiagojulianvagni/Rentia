// Simulador de precio de Mercado Libre de punta a punta: base Postgres en memoria con las migraciones
// reales y respuestas sintéticas de la API de Mercado Libre. Sin red, sin cuentas reales y sin cambios en publicaciones.
const assert=require('node:assert/strict');
const {createPostgres,createLoader}=require('./lib/harness.cjs');
const env={MELI_APP_ID:'fixture',MELI_APP_SECRET:'fixture-secret',TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),RENTIA_PUBLIC_ORIGIN:'https://fixture.example.invalid'};
let user={id:'store-price',role:'owner',clerkUserId:'fixture-owner'};
const load=createLoader({env,session:{getRentiaUser:async()=>user,canManageRentia:v=>['owner','admin'].includes(v.role)},nextServer:{NextResponse:{json:Response.json}}});
const rules=load('lib/meli-shipping-rule-sync.ts'),shipments=load('app/api/mercadolibre/shipments/route.ts'),client=load('db/client.ts'),meli=load('db/mercadolibre.ts'),crypt=load('lib/token-crypto.ts'),calc=load('lib/meli-price-calc.ts'),endpoint=load('app/api/mercadolibre/price/route.ts');
const {simulateMeliPrice}=calc;

// Tarifas sintéticas: 14 % de comisión; debajo de 33.000, costo fijo de 2.740 y sin envío obligatorio;
// desde 33.000, sin costo fijo pero con envío gratis obligatorio de 6.190.
const requests=[];
// Lo que Mercado Libre aplica de verdad: en las tarifas (tariffRule) y en la marca de las publicaciones (itemsRule).
let tariffRule=33000,itemsRule=33000;
const item=(id,price,title)=>({id,seller_id:999,title,price,currency_id:'ARS',listing_type_id:'gold_special',category_id:'MLA1234',shipping:{mode:'me2',logistic_type:'drop_off',free_shipping:price>=itemsRule,tags:price>=itemsRule?['mandatory_free_shipping']:[]}});
globalThis.fetch=async(input,options)=>{
  const url=new URL(String(input));requests.push(url);
  assert.equal(url.origin,'https://api.mercadolibre.com');
  assert.equal(options.method,undefined,'solo lectura');
  assert.equal(options.headers.authorization,'Bearer synthetic-access');
  if(url.pathname==='/items/MLA123')return Response.json(item('MLA123',32999,'Set x5 cuchillos con soporte'));
  if(url.pathname==='/items/MLA124')return Response.json(item('MLA124',31000,'Tabla de picar'));
  if(url.pathname==='/items/MLA125')return Response.json(item('MLA125',27000,'Pinza de cocina'));
  if(url.pathname==='/items/MLA777')return Response.json({id:'MLA777',seller_id:111,title:'Ajena',price:1000,currency_id:'ARS',listing_type_id:'gold_special',shipping:{}});
  if(url.pathname==='/users/999/shipping_options/free'){
    assert.match(url.searchParams.get('item_id'),/^MLA12[345]$/);
    return Response.json({coverage:{all_country:{list_cost:url.searchParams.get('free_shipping')==='true'?6190:0,currency_id:'ARS',billable_weight:900}}});
  }
  if(url.pathname==='/sites/MLA/listing_prices'){
    const price=Number(url.searchParams.get('price'));
    // Revisión diaria del monto: consulta sin Mercado Envíos (siempre hay costo fijo debajo del monto).
    const probe=url.searchParams.get('shipping_mode')==='not_specified';
    if(!probe){assert.equal(url.searchParams.get('billable_weight'),'900','manda el peso facturable que obliga Argentina');assert.equal(url.searchParams.get('logistic_type'),'drop_off');}
    const fixed=price<tariffRule?2740:0;
    return Response.json([[{listing_type_id:'gold_special',sale_fee_amount:Math.round(price*0.14*100)/100+fixed,sale_fee_details:{percentage_fee:14,fixed_fee:fixed,financing_add_on_fee:0}}]]);
  }
  return Response.json({message:'unexpected'},{status:400});
};

async function main(){
  const sql=await createPostgres();client.setDatabase(sql.driver);
  const now=new Date().toISOString();
  for(const id of ['store-price','other'])await sql.run('INSERT INTO accounts(user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,id+'@example.invalid','Owner','Store',now,now,now);
  const token=await crypt.encryptToken(JSON.stringify({version:1,accessToken:'synthetic-access',refreshToken:'synthetic-refresh',expiresAt:Date.now()+3600000,sellerId:'999'}),env.TOKEN_ENCRYPTION_KEY);
  await meli.saveMercadoLibreConnection({userId:'store-price',sellerId:'999',encryptedToken:token.encryptedToken,iv:token.iv,scopes:'read offline_access'});
  const get=query=>endpoint.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/mercadolibre/price?'+query));
  const response=await get('item=MLA123&price=33999');
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.listing.title,'Set x5 cuchillos con soporte');
  // Hoy (32.999): sin envío gratis, con costo fijo. Con 33.999: envío obligatorio de 6.190, sin costo fijo.
  assert.deepEqual([body.current.price,body.current.fixedFee,body.current.shipping,body.current.mandatoryFree],[32999,2740,0,false]);
  assert.deepEqual([body.proposed.price,body.proposed.fixedFee,body.proposed.shipping,body.proposed.mandatoryFree],[33999,0,6190,true]);
  const costs={unitCost:12000,taxRate:0,otherRate:0};
  const before=simulateMeliPrice(body.current,costs).profit,after=simulateMeliPrice(body.proposed,costs).profit;
  assert.ok(after<before,'subir 1.000 el precio deja menos plata por cruzar el umbral');
  assert.equal(Math.round(before-after),Math.round(6190-2740-1000*0.86));

  // El umbral es editable y las consultas son solo de lectura y de la propia cuenta.
  // El monto de envío gratis obligatorio es la regla de Mercado Libre: no se puede cambiar desde el navegador.
  assert.equal((await (await get('item=MLA123&price=33999&threshold=40000')).json()).proposed.mandatoryFree,true);
  assert.equal((await get('item=MLA777&price=900')).status,404);
  assert.equal((await get('item=../users/1&price=1')).status,400);
  assert.equal((await get('item=MLA123&price=abc')).status,400);
  user={...user,id:'other'};
  assert.deepEqual(await (await get('item=MLA123')).json(),{connected:false});

  user={...user,id:'store-price'};
  for(const [id,price] of [['MLA123',32999],['MLA124',31000],['MLA125',27000]]){
    await sql.run("INSERT INTO products (user_id,provider,external_product_id,name,published,synced_at) VALUES (?,'mercadolibre',?,?,1,?)",'store-price',id,id,now);
    await sql.run("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,sku,price,cost,stock,stock_management,synced_at) VALUES (?,'mercadolibre',?,?,NULL,?,0,1,1,?)",'store-price',id,id,price,now);
  }
  // Revisión diaria: mismo monto, confirmado.
  const day1=new Date('2026-12-12T09:00:00Z'),day2=new Date('2026-12-13T09:00:00Z'),day3=new Date('2026-12-14T09:00:00Z');
  let check=await rules.refreshMeliShippingRule(day1);
  assert.deepEqual([check.threshold,check.status,check.changed,check.found],[33000,'confirmado',false,33000]);
  assert.equal((await rules.refreshMeliShippingRule(new Date('2026-12-12T15:00:00Z'))).skipped,'fresh','una vez por día');
  // Mercado Libre baja el monto a 30.000 (tarifas y publicaciones coinciden): se actualiza solo.
  tariffRule=30000;itemsRule=30000;
  check=await rules.refreshMeliShippingRule(day2);
  assert.deepEqual([check.threshold,check.status,check.changed],[30000,'confirmado',true]);
  const quote=await (await get('item=MLA124&price=29000')).json();
  assert.deepEqual([quote.threshold,quote.rule.previous,quote.rule.recent,quote.current.mandatoryFree,quote.proposed.mandatoryFree],[30000,33000,true,true,false]);
  const ops=await (await shipments.GET(new Request(env.RENTIA_PUBLIC_ORIGIN+'/api/mercadolibre/shipments'))).json();
  assert.deepEqual([ops.shippingRuleChange.threshold,ops.shippingRuleChange.previous],[30000,33000],'el panel lo avisa en Alertas');
  // Las tarifas dicen 25.000 pero la publicación de 27.000 sigue sin la marca: no se cambia, queda en duda.
  tariffRule=25000;
  check=await rules.refreshMeliShippingRule(day3);
  assert.deepEqual([check.threshold,check.status],[30000,'dudoso']);
  assert.equal((await (await get('item=MLA124')).json()).rule.status,'dudoso');
  assert.ok(requests.every(url=>!/\/(?:items|users)\/[^/]+\/(?:edit|update)/.test(url.pathname)),'nunca modifica publicaciones');

  console.log('PASS: simulador de precio de Mercado Libre: tarifas por precio, umbral de envío gratis fijo de Mercado Libre, peso facturable, solo lectura, publicaciones propias, validación de parámetros y revisión diaria del monto (sin cambio, cambio confirmado y cambio dudoso). Solo datos sintéticos.');
}
main().catch(error=>{console.error(error);process.exit(1);});
