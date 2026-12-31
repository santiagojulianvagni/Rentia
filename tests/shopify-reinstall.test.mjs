import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Desinstalar Rentia en Shopify y volver a instalarla enseguida: el aviso de la desinstalación puede
// llegar después de que la persona ya volvió. El permiso se pide de nuevo igual, y el aviso atrasado
// no corta la conexión nueva.
globalThis.__clerk={userId:null,orgId:null,role:'org:admin'};
const clerkStub=`
export async function auth(){return {userId:globalThis.__clerk.userId,orgId:globalThis.__clerk.orgId,orgRole:globalThis.__clerk.orgId?globalThis.__clerk.role:undefined};}
export async function clerkClient(){return {organizations:{getOrganizationMembershipList:async()=>({data:[{role:globalThis.__clerk.role}]})}};}`;
registerHooks({resolve(specifier,context,next){
  if(specifier==='@clerk/nextjs/server')return {url:'data:text/javascript,'+encodeURIComponent(clerkStub),shortCircuit:true};
  if(specifier==='next/headers')return {url:'data:text/javascript,'+encodeURIComponent('export async function cookies(){return {get:()=>undefined};}'),shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64');
process.env.SHOPIFY_CLIENT_ID='client';process.env.SHOPIFY_CLIENT_SECRET='secret';
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const shopify=await import('../lib/shopify.ts');
const start=await import('../app/api/integrations/shopify/start/route.ts');

const SHOP='casa-norte.myshopify.com',OTHER='otra.myshopify.com',now='2026-12-30T10:00:00.000Z';
const SCOPES='read_orders,read_all_orders,read_products,read_inventory';
// Shopify de mentira: qué permisos acepta y cómo está el cobro.
const shop={accepted:new Set(),refresh:200,down:false,charge:'ACTIVE',calls:[]};
globalThis.fetch=async(input,init={})=>{
  const url=String(input);shop.calls.push(url);
  if(shop.down)throw new Error('offline');
  if(url.endsWith('/admin/oauth/access_token')){
    if(shop.refresh!==200)return new Response('{}',{status:shop.refresh});
    shop.accepted.add('renewed');
    return Response.json({access_token:'renewed',refresh_token:'r2',expires_in:3600});
  }
  if(!shop.accepted.has(init.headers['x-shopify-access-token']))return new Response('{}',{status:401});
  if(String(init.body).includes('AppSubscription'))return Response.json({data:{node:{id:'gid://shopify/AppSubscription/9',status:shop.charge,currentPeriodEnd:null,test:true}}});
  return Response.json({data:{shop:{id:'1'}}});
};
async function seed(token={access:'live'}) {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  Object.assign(shop,{accepted:new Set(['live']),refresh:200,down:false,charge:'ACTIVE',calls:[]});
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('a','a@example.invalid','Owner','Store',$1,$1,$1)",[now]);
  await pg.query("INSERT INTO store_identity_links (store_user_id,clerk_organization_id,owner_clerk_user_id,created_at,updated_at) VALUES ('a','org_a','user_a',$1,$1)",[now]);
  globalThis.__clerk={userId:'user_a',orgId:'org_a',role:'org:admin'};
  await shopify.saveShopifyConnection('a',SHOP,token,SCOPES);
  await database.getOrCreateSubscription('a');
  await pg.query("UPDATE subscriptions SET plan_id='starter',status='active',provider='shopify',provider_status='authorized',provider_subscription_id='gid://shopify/AppSubscription/9',current_period_end='2027-01-30T00:00:00.000Z' WHERE user_id='a'");
  return pg;
}
const open=async()=>{
  const params=new URLSearchParams({shop:SHOP,timestamp:'1'});
  const message=[...params.entries()].sort(([a],[b])=>a<b?-1:1).map(([k,v])=>`${k}=${v}`).join('&');
  params.set('hmac',createHmac('sha256','secret').update(message).digest('hex'));
  const url=new URL((await start.GET(new Request(`https://rentia.example.invalid/api/integrations/shopify/start?${params}`))).headers.get('location'));
  return url.hostname===SHOP?'permission':url.pathname;
};
const status=async pg=>(await pg.query("SELECT status FROM integrations WHERE external_store_id=$1",[SHOP])).rows[0].status;
const billing=async pg=>(await pg.query("SELECT provider_status FROM subscriptions WHERE user_id='a'")).rows[0].provider_status;

test('opening Rentia from Shopify goes straight to the panel while the permission works',async()=>{
  await seed();
  assert.equal(await open(),'/panel');
  // Un permiso vencido se renueva solo, sin pasar por Shopify.
  await seed({access:'old',refresh:'r',expiresAt:'2020-01-01T00:00:00.000Z'});
  assert.equal(await open(),'/panel');
  // Si Shopify no contesta no se frena a nadie.
  await seed();shop.down=true;
  assert.equal(await open(),'/panel');
});

test('reinstalling before the uninstall notice arrives asks for the permission again',async()=>{
  await seed();shop.accepted.clear();
  assert.equal(await open(),'permission');
  await seed({access:'old',refresh:'r',expiresAt:'2020-01-01T00:00:00.000Z'});shop.refresh=400;
  assert.equal(await open(),'permission');
});

test('the check looks at the store being opened, not at the last one connected',async()=>{
  await seed();
  await new Promise(resolve=>setTimeout(resolve,5));
  await shopify.saveShopifyConnection('a',OTHER,{access:'dead'},SCOPES);
  assert.equal(await open(),'/panel');
});

test('a real uninstall disconnects the store and ends the charge',async()=>{
  const pg=await seed();shop.accepted.clear();
  assert.equal((await shopify.processShopifyWebhook(SHOP,'app/uninstalled',{})).reinstalled,undefined);
  assert.equal(await status(pg),'disconnected');
  assert.equal(await billing(pg),'cancelled');
});

test('a late uninstall notice does not cut the new connection, but ends the charge Shopify cancelled',async()=>{
  const pg=await seed();shop.charge='CANCELLED';
  assert.equal((await shopify.processShopifyWebhook(SHOP,'app/uninstalled',{})).reinstalled,true);
  assert.equal(await status(pg),'connected');
  assert.equal(await billing(pg),'cancelled');
  // Si ya eligió un plan nuevo después de volver a instalar, ese cobro sigue.
  const again=await seed();
  await shopify.processShopifyWebhook(SHOP,'app/uninstalled',{});
  assert.equal(await status(again),'connected');
  assert.equal(await billing(again),'authorized');
});
