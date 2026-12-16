import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Facturador y Mercado Libre: revisar si la venta ya tiene factura y subir el PDF (API simulada).
// La sincronización de Mercado Libre usa sintaxis que Node no puede solo "despojar": se transpila.
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  const source=readFileSync(fileURLToPath(url),'utf8');
  return {format:'module',shortCircuit:true,source:ts.transpileModule(source,{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
const {setDatabase}=await import('../db/client.ts');

test('revisa las facturas existentes y sube el PDF a la venta',async()=>{
  Object.assign(process.env,{MELI_APP_ID:'12345',MELI_APP_SECRET:'synthetic',TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),RENTIA_PUBLIC_ORIGIN:'https://rentia.example.invalid'});
  const {encryptToken}=await import('../lib/token-crypto.ts');
  const {meliInvoiceCheck,meliUploadFiscalDocument}=await import('../lib/mercadolibre-sync.ts');
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Ana','Casa','2026-11-01','2026-11-01','2026-11-01')");
  const token=await encryptToken(JSON.stringify({version:1,accessToken:'fixture-access',refreshToken:'fixture-refresh',expiresAt:Date.now()+3600000,sellerId:'777'}),process.env.TOKEN_ENCRYPTION_KEY);
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('s','mercadolibre','777',$1,$2,'connected','2026-11-01','2026-11-01')",[token.encryptedToken,token.iv]);
  const requests=[];
  const notFound=()=>Response.json({message:'not found',error:'not_found',status:404},{status:404});
  const original=globalThis.fetch;
  globalThis.fetch=async(input,options={})=>{
    const url=new URL(String(input));requests.push(`${options.method||'GET'} ${url.pathname}`);
    assert.equal(options.headers.authorization,'Bearer fixture-access');
    // 100: limpia · 101: facturada por Mercado Libre · 102: PDF ya subido por otro sistema · 103: carrito · 104: sin permiso
    const packs={100:null,101:null,102:null,103:2000000000555,104:null};
    const match=/^\/orders\/(\d+)$/.exec(url.pathname);
    if(match)return Response.json({id:Number(match[1]),pack_id:packs[match[1]]??null});
    if(url.pathname==='/users/777/invoices/orders/101')return Response.json({id:2000000009876543,status:'authorized'});
    if(url.pathname==='/users/777/invoices/orders/104')return Response.json({message:'Access Denied',error:'forbidden',status:403},{status:403});
    if(/^\/users\/777\/invoices\/orders\/\d+$/.test(url.pathname))return notFound();
    if(url.pathname==='/packs/102/fiscal_documents'&&!options.method)return Response.json({pack_id:102,fiscal_documents:[{id:'f-1',date:'2026-12-01T10:00:00Z',file_type:'application/pdf',filename:'factura.pdf'}]});
    if(/^\/packs\/\d+\/fiscal_documents$/.test(url.pathname)&&!options.method)return notFound();
    if(url.pathname==='/packs/100/fiscal_documents'&&options.method==='POST'){
      const file=options.body.get('fiscal_document');
      assert.equal(file.type,'application/pdf');
      assert.equal(file.name,'Factura-B-00005-00000001.pdf');
      assert.equal((await file.text()).slice(0,8),'%PDF-1.4');
      return Response.json({ids:['777_abc']});
    }
    if(url.pathname==='/packs/2000000000555/fiscal_documents'&&options.method==='POST')return Response.json({message:'File Not allowed, a file already exists',error:'conflict',status:409},{status:409});
    throw new Error(`Ruta inesperada ${options.method||'GET'} ${url.pathname}`);
  };
  try {
    assert.equal(await meliInvoiceCheck('s','100'),'clear');
    assert.equal(await meliInvoiceCheck('s','101'),'invoiced');
    assert.equal(await meliInvoiceCheck('s','102'),'invoiced');
    assert.equal(await meliInvoiceCheck('s','103'),'cart');
    assert.equal(await meliInvoiceCheck('s','104'),'unknown');
    await assert.rejects(()=>meliInvoiceCheck('s','../users/1'));
    const pdf=Buffer.from('%PDF-1.4\nprueba');
    assert.deepEqual(await meliUploadFiscalDocument('s','100',pdf,'Factura-B-00005-00000001.pdf'),{ok:true,ids:['777_abc']});
    // En un carrito se sube al pack; si ya hay un PDF, Mercado Libre responde 409.
    assert.deepEqual(await meliUploadFiscalDocument('s','103',pdf,'Factura-B-00005-00000002.pdf'),{ok:false,reason:'already_uploaded'});
    assert.deepEqual(await meliUploadFiscalDocument('s','100',Buffer.alloc(1_000_001),'grande.pdf'),{ok:false,reason:'too_large'});
    assert.ok(requests.includes('POST /packs/100/fiscal_documents'));
    assert.ok(requests.includes('POST /packs/2000000000555/fiscal_documents'));
  } finally {globalThis.fetch=original;}
});
