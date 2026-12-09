import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Desconectar integraciones desde el panel: Meta Ads se corta en Rentia (borra el token);
// Tiendanube se corta desinstalando la app desde el Administrador Nube, así que solo damos el link.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const {tiendanubeAppsAdminLink,TIENDANUBE_LOGIN_URL}=await import('../lib/tiendanube-admin.ts');
const now='2026-12-09T10:00:00.000Z';

async function seed() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['a','b'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store',$3,$3,$3)",[id,`${id}@example.invalid`,now]);
  await database.saveIntegration({userId:'a',provider:'meta',storeId:'fb-1',encryptedToken:'sealed',iv:'iv',scopes:'ads_read'});
  await database.saveIntegration({userId:'a',provider:'tiendanube',storeId:'777',encryptedToken:'sealed-tn',iv:'iv',scopes:'read_orders'});
  await database.saveIntegration({userId:'b',provider:'meta',storeId:'fb-1',encryptedToken:'sealed-b',iv:'iv-b',scopes:'ads_read'});
  return pg;
}

test('disconnecting Meta clears only that account and provider, and deletes the token',async()=>{
  const pg=await seed();
  assert.equal(await database.disconnectIntegration('a','meta'),true);
  const rows=(await pg.query('SELECT user_id,provider,status,encrypted_access_token,token_iv FROM integrations ORDER BY user_id,provider')).rows;
  assert.deepEqual(rows,[
    {user_id:'a',provider:'meta',status:'disconnected',encrypted_access_token:'',token_iv:''},
    {user_id:'a',provider:'tiendanube',status:'connected',encrypted_access_token:'sealed-tn',token_iv:'iv'},
    {user_id:'b',provider:'meta',status:'connected',encrypted_access_token:'sealed-b',token_iv:'iv-b'},
  ]);
  assert.equal(await database.getIntegrationCredentials('a','meta'),null,'the sync no longer finds credentials');
  assert.equal(await database.disconnectIntegration('a','meta'),false,'a second click changes nothing');
});

test('connecting again after a disconnect works as a fresh connection',async()=>{
  const pg=await seed();
  await database.disconnectIntegration('a','meta');
  await database.saveIntegration({userId:'a',provider:'meta',storeId:'fb-1',encryptedToken:'new',iv:'iv2',scopes:'ads_read'});
  const row=(await pg.query("SELECT status,encrypted_access_token FROM integrations WHERE user_id='a' AND provider='meta'")).rows[0];
  assert.deepEqual(row,{status:'connected',encrypted_access_token:'new'});
});

test('the Tiendanube admin link points to the store apps page, only on Tiendanube domains',()=>{
  assert.equal(tiendanubeAppsAdminLink({original_domain:'prueba3880.mitiendanube.com'}),'https://prueba3880.mitiendanube.com/admin/apps/');
  assert.equal(tiendanubeAppsAdminLink({original_domain:'',url_with_protocol:'https://casa.mitiendanube.com/'}),'https://casa.mitiendanube.com/admin/apps/');
  assert.equal(tiendanubeAppsAdminLink({original_domain:'loja.lojavirtualnuvem.com.br'}),'https://loja.lojavirtualnuvem.com.br/admin/apps/');
  assert.equal(tiendanubeAppsAdminLink({original_domain:'evil.example.com'}),TIENDANUBE_LOGIN_URL);
  assert.equal(tiendanubeAppsAdminLink({original_domain:'mitiendanube.com.evil.io'}),TIENDANUBE_LOGIN_URL);
  assert.equal(tiendanubeAppsAdminLink(null),TIENDANUBE_LOGIN_URL);
});
