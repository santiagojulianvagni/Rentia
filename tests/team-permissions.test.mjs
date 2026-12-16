import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Equipo con permisos por área: qué ve cada uno, qué puede cambiar y cómo lo revisa el servidor.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const perms=await import('../lib/team-permissions.ts');
const {createRoute,HttpError}=await import('../server/http/handler.ts');
const {setDatabase}=await import('../db/client.ts');
const store=await import('../server/team-permissions.ts');

const marketing=perms.PROFILES.find(profile=>profile.id==='marketing').permissions;

test('permisos de cada rol y perfiles',()=>{
  assert.deepEqual(perms.effectivePermissions('owner',marketing),perms.allAreas('edit'));
  assert.deepEqual(perms.effectivePermissions('admin',null),perms.allAreas('edit'));
  assert.deepEqual(perms.effectivePermissions('member',null),perms.allAreas('view'));
  assert.deepEqual(perms.effectivePermissions('member',marketing),marketing);
  assert.equal(perms.profileOf(marketing),'marketing');
  assert.equal(perms.profileOf({...marketing,equipo:'view'}),null);
  assert.deepEqual(perms.normalizePermissions({publicidad:'edit'}),{...perms.allAreas('none'),publicidad:'edit'});
  assert.equal(perms.normalizePermissions({publicidad:'admin'}),null);
  assert.equal(perms.normalizePermissions([]),null);
});

test('cada sección y cada pedido pertenecen a un área',()=>{
  assert.equal(perms.areaForSection('cashflow'),'finanzas');
  assert.equal(perms.areaForSection('facturas'),'facturacion');
  assert.equal(perms.areaForSection('publicidad:meta'),'publicidad');
  assert.equal(perms.areaForApiPath('/api/invoicing/approve'),'facturacion');
  assert.equal(perms.areaForApiPath('/api/mercadolibre/billing'),'finanzas');
  assert.equal(perms.areaForApiPath('/api/mercadolibre/shipments'),'productos');
  assert.equal(perms.areaForApiPath('/api/account'),null);
  assert.equal(perms.areaForApiPath('/api/account/goal'),'ventas');
  // Marketing ve ventas pero no las cambia, edita publicidad y no ve finanzas.
  assert.equal(perms.allowsRequest(marketing,'/api/orders','GET'),true);
  assert.equal(perms.allowsRequest(marketing,'/api/orders/item-cost','POST'),false);
  assert.equal(perms.allowsRequest(marketing,'/api/ads/utm','POST'),true);
  assert.equal(perms.allowsRequest(marketing,'/api/cashflow/accounts','GET'),false);
  assert.equal(perms.allowsRequest(marketing,'/api/invoicing','GET'),false);
  // Lo que el panel necesita para arrancar se puede leer igual, pero no cambiar.
  assert.equal(perms.allowsRequest(marketing,'/api/settings','GET'),true);
  assert.equal(perms.allowsRequest(marketing,'/api/settings','PATCH'),false);
  assert.equal(perms.allowsRequest(marketing,'/api/errors','POST'),true);
});

test('el servidor bloquea lo que no se ve y los cambios sin permiso',async()=>{
  const user={id:'store',role:'member'};
  let current=marketing;
  const route=createRoute({getUser:async()=>user,canManage:()=>false,configuredOrigin:()=>'https://rentia.example',
    permits:async(_user,pathname,method,manager)=>{const area=perms.areaForApiPath(pathname);if(!area)return !manager;return manager?current[area]==='edit':perms.allowsRequest(current,pathname,method);}});
  const read=route({},async()=>({ok:true}));
  const manage=route({access:'manager'},async()=>({ok:true}));
  const call=async(handler,path,method='GET')=>{const response=await handler(new Request(`https://rentia.example${path}`,{method}));return [response.status,(await response.json()).error];};
  assert.deepEqual(await call(read,'/api/orders'),[200,undefined]);
  assert.deepEqual(await call(read,'/api/cashflow/receivables'),[403,'area_forbidden']);
  assert.deepEqual(await call(manage,'/api/ads/utm','POST'),[200,undefined]);
  assert.deepEqual(await call(manage,'/api/team','POST'),[403,'forbidden']);
  current=perms.allAreas('view');
  assert.deepEqual(await call(manage,'/api/ads/utm','POST'),[403,'forbidden']);
  assert.ok(HttpError);
});

test('permisos guardados: invitación, primer ingreso y otra tienda',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const user of ['a','b'])await pg.query(`INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('${user}','${user}@example.com','Ana','Tienda','2026-08-01','2026-08-01','2026-08-01')`);
  const contador=perms.PROFILES.find(profile=>profile.id==='contador').permissions;
  // Se invita por mail con el perfil Contador.
  await store.savedInvitePermissions('a','Estudio@Contable.com',contador,'owner-clerk');
  assert.deepEqual((await store.listPermissions('a')).byEmail('estudio@contable.com'),contador);
  // Cuando entra por primera vez, los permisos pasan a su usuario.
  const member={id:'a',role:'member',clerkUserId:'user_123',email:'estudio@contable.com'};
  assert.deepEqual(await store.permissionsFor(member),contador);
  const saved=await store.listPermissions('a');
  assert.deepEqual(saved.byMember('user_123'),contador);
  assert.equal(saved.byEmail('estudio@contable.com'),null);
  // En otra tienda no tiene nada guardado: ve lo de su rol.
  assert.deepEqual(await store.permissionsFor({...member,id:'b',clerkUserId:'user_999'}),perms.allAreas('view'));
  // El dueño siempre todo, y un cambio se ve después de limpiar la memoria.
  assert.deepEqual(await store.permissionsFor({id:'a',role:'owner',clerkUserId:'own',email:'a@example.com'}),perms.allAreas('edit'));
  await store.savePermissions('a','user_123',marketing,'owner-clerk');
  store.forgetPermissionsCache('a');
  assert.deepEqual(await store.permissionsFor(member),marketing);
  assert.equal(await store.canEditArea(member,'publicidad'),true);
  assert.equal(await store.canEditArea(member,'finanzas'),false);
  await store.deletePermissions('a','user_123');
  store.forgetPermissionsCache('a');
  assert.deepEqual(await store.permissionsFor(member),perms.allAreas('view'));
});
