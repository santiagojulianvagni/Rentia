import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// TikTok Ads: partes puras (tramos de fechas, lectura del reporte, mensajes de error) y cómo entra
// TikTok en la ganancia por campaña y en el estado de las conexiones. El flujo completo con la API
// simulada está en scripts/test-tiktok.cjs.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {tiktokDateWindows,tiktokInsightFromRow,tiktokErrorMessage,TiktokError}=await import('../lib/tiktok.ts');
const {campaignProfits}=await import('../lib/campaign-profit.ts');
const {connectionHealth}=await import('../lib/connection-health.ts');
const {connectedChannels}=await import('../lib/panel-channels.ts');

test('the history is split into consecutive windows of at most 30 days',()=>{
  const windows=tiktokDateWindows('2025-12-13','2026-12-13');
  assert.equal(windows.length,13);
  assert.deepEqual(windows[0],{start:'2025-12-13',end:'2026-01-11'});
  assert.equal(windows.at(-1).end,'2026-12-13');
  for (const [index,window] of windows.entries()) {
    const span=(Date.parse(window.end)-Date.parse(window.start))/86400000+1;
    assert.ok(span>=1&&span<=30,`${window.start}..${window.end}`);
    if (index) assert.equal((Date.parse(window.start)-Date.parse(windows[index-1].end))/86400000,1);
  }
  assert.deepEqual(tiktokDateWindows('2026-12-13','2026-12-13'),[{start:'2026-12-13',end:'2026-12-13'}]);
  assert.deepEqual(tiktokDateWindows('2026-12-14','2026-12-13'),[]);
});

test('report rows become daily campaign records (TikTok sends every metric as text)',()=>{
  assert.deepEqual(tiktokInsightFromRow({dimensions:{campaign_id:'17',stat_time_day:'2026-12-01 00:00:00'},metrics:{campaign_name:'Verano',currency:'ars',spend:'14.68',impressions:'1079',clicks:'12',complete_payment:'2',total_complete_payment_rate:'45000.5'}}),
    {campaignId:'17',date:'2026-12-01',campaignName:'Verano',currency:'ARS',spend:14.68,impressions:1079,clicks:12,purchases:2,purchaseValue:45000.5});
  assert.equal(tiktokInsightFromRow({dimensions:{campaign_id:'17',stat_time_day:'-'},metrics:{}}),null);
  assert.equal(tiktokInsightFromRow({dimensions:{},metrics:{spend:'1'}}),null);
  assert.equal(tiktokInsightFromRow({dimensions:{campaign_id:'9',stat_time_day:'2026-12-02 00:00:00'},metrics:{spend:'-'}}).spend,0);
});

test('TikTok errors are shown in Spanish, never with TikTok’s own text',()=>{
  assert.match(tiktokErrorMessage(new TiktokError(40105,'Access token invalid')),/Volvé a conectar TikTok Ads/);
  assert.match(tiktokErrorMessage(new TiktokError(40100,'Too many requests')),/pausa/);
  assert.equal(tiktokErrorMessage(new Error('socket hang up')),'No pudimos leer los datos de TikTok Ads. Probá de nuevo en unos minutos.');
});

test('TikTok campaigns join the campaign profit table with the store margin',()=>{
  const rows=campaignProfits({meta:[],mercadolibre:[],tiktok:[{external_campaign_id:'c1',name:'Verano',spend:1000,purchases:3,purchase_value:5000},{external_campaign_id:'c2',name:'Sin nada',spend:0,purchases:0,purchase_value:0}],metaMargin:0.3,meliMargin:null});
  assert.equal(rows.length,1,'sin inversión ni ventas no aparece');
  assert.deepEqual([rows[0].key,rows[0].channel,rows[0].roas,rows[0].profit,rows[0].verdict],['tiktok:c1','tiktok',5,500,'gana']);
});

test('TikTok shows in the connected channels and the connection status like Meta',()=>{
  assert.ok(connectedChannels([{provider:'tiktok',status:'connected'}]).has('tiktok'));
  assert.equal(connectedChannels([{provider:'tiktok',status:'disconnected'}]).has('tiktok'),false);
  const base={loaded:true,integrations:[{provider:'tiktok',status:'connected'}],tiendanube:null,meta:null,metaSelected:false,mercadolibre:null,tiendanubeRunning:false,metaRunning:false,meliRunning:false};
  const now=Date.parse('2026-12-13T12:00:00Z');
  const synced={status:'success',last_completed_at:'2026-12-13T11:55:00Z',last_error:null};
  assert.equal(connectionHealth({...base,tiktok:synced,tiktokSelected:true},now).tone,'healthy');
  assert.equal(connectionHealth({...base,tiktok:{...synced,status:'error',last_error:'TikTok pidió una pausa.',last_completed_at:'2026-12-12T11:55:00Z'},tiktokSelected:true},now).label,'Revisar conexiones');
  assert.equal(connectionHealth({...base,tiktok:synced,tiktokSelected:false},now).tone,'warning','sin cuenta elegida');
});
