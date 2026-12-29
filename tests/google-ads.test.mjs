import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Google Ads: partes puras (lectura de filas GAQL, consulta, permiso de inicio, mensajes de error) y
// cómo entra Google en la ganancia por campaña y en el estado de las conexiones. El flujo completo
// con la API simulada está en scripts/test-google-ads.cjs.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {googleAdsInsightFromRow,googleAdsSpendQuery,googleAdsErrorMessage,GoogleAdsError,formatCustomerId,isGoogleAdsReadPath,GOOGLE_ADS_API}=await import('../lib/google-ads.ts');
const {campaignProfits}=await import('../lib/campaign-profit.ts');
const {connectionHealth}=await import('../lib/connection-health.ts');
const {connectedChannels}=await import('../lib/panel-channels.ts');

test('GAQL rows become daily campaign records with the cost converted from micros',()=>{
  assert.deepEqual(googleAdsInsightFromRow({campaign:{resourceName:'customers/1/campaigns/17',id:'17',name:'Búsqueda',status:'ENABLED'},metrics:{costMicros:'14680000',impressions:'1079',clicks:'12',conversions:2.5,conversionsValue:45000.5},segments:{date:'2026-12-01'}}),
    {campaignId:'17',date:'2026-12-01',campaignName:'Búsqueda',campaignStatus:'ENABLED',spend:14.68,impressions:1079,clicks:12,conversions:2.5,conversionsValue:45000.5});
  // Google omite los valores en cero.
  assert.deepEqual(googleAdsInsightFromRow({campaign:{id:'9'},metrics:{},segments:{date:'2026-12-02'}}),
    {campaignId:'9',date:'2026-12-02',campaignName:'Campaña sin nombre',campaignStatus:null,spend:0,impressions:0,clicks:0,conversions:0,conversionsValue:0});
  assert.equal(googleAdsInsightFromRow({campaign:{id:'9'},metrics:{costMicros:'1'},segments:{}}),null);
  assert.equal(googleAdsInsightFromRow({campaign:{},metrics:{},segments:{date:'2026-12-02'}}),null);
});

test('the spend query is a campaign-level GAQL read with every field Rentia needs',()=>{
  const query=googleAdsSpendQuery('2025-12-13','2026-12-13');
  for (const field of ['campaign.id','campaign.name','campaign.status','segments.date','metrics.cost_micros','metrics.impressions','metrics.clicks','metrics.conversions','metrics.conversions_value']) assert.ok(query.includes(field),field);
  assert.match(query,/^SELECT .* FROM campaign WHERE segments\.date BETWEEN '2025-12-13' AND '2026-12-13'$/);
  assert.throws(()=>googleAdsSpendQuery("2026-01-01' OR 1=1 --",'2026-12-13'));
  assert.equal(GOOGLE_ADS_API,'https://googleads.googleapis.com/v26');
  assert.ok(isGoogleAdsReadPath('customers:listAccessibleCustomers'));
  assert.ok(isGoogleAdsReadPath('customers/1234567890/googleAds:search'));
  for (const path of ['customers/1234567890/campaigns:mutate','customers/1234567890/googleAds:mutate','customers/1234567890/campaignBudgets:mutate','customers/1/googleAds:searchStream/../mutate']) assert.equal(isGoogleAdsReadPath(path),false,path);
  assert.equal(formatCustomerId('1234567890'),'123-456-7890');
});

test('Google errors are shown in Spanish, never with Google’s own text',()=>{
  assert.match(googleAdsErrorMessage(new GoogleAdsError(400,'invalid_grant','Token has been expired or revoked.')),/Volvé a conectar Google Ads/);
  assert.match(googleAdsErrorMessage(new GoogleAdsError(403,'USER_PERMISSION_DENIED','User does not have permission')),/Volvé a conectar Google Ads/);
  assert.match(googleAdsErrorMessage(new GoogleAdsError(429,'RESOURCE_EXHAUSTED','Too many requests')),/pausa/);
  assert.equal(googleAdsErrorMessage(new Error('socket hang up')),'No pudimos leer los datos de Google Ads. Probá de nuevo en unos minutos.');
});

test('Google Ads campaigns join the campaign profit table with the store margin and their status',()=>{
  const rows=campaignProfits({meta:[],mercadolibre:[],google:[{external_campaign_id:'g1',name:'Búsqueda',status:'ENABLED',spend:1000,conversions:3,conversions_value:5000},{external_campaign_id:'g2',name:'Pausada',status:'PAUSED',spend:500,conversions:0,conversions_value:0},{external_campaign_id:'g3',name:'Sin nada',status:'ENABLED',spend:0,conversions:0,conversions_value:0}],metaMargin:0.3,meliMargin:null});
  assert.equal(rows.length,2,'sin inversión ni ventas no aparece');
  const search=rows.find(row=>row.key==='google_ads:g1');
  assert.deepEqual([search.channel,search.active,search.roas,search.profit,search.verdict],['google_ads',true,5,500,'gana']);
  assert.equal(rows.find(row=>row.key==='google_ads:g2').active,false,'pausada');
});

test('Google Ads shows in the connected channels and the connection status like TikTok',()=>{
  assert.ok(connectedChannels([{provider:'google_ads',status:'connected'}]).has('google_ads'));
  assert.equal(connectedChannels([{provider:'google_ads',status:'disconnected'}]).has('google_ads'),false);
  const base={loaded:true,integrations:[{provider:'google_ads',status:'connected'}],tiendanube:null,meta:null,metaSelected:false,mercadolibre:null,tiendanubeRunning:false,metaRunning:false,meliRunning:false};
  const now=Date.parse('2026-12-13T12:00:00Z');
  const synced={status:'success',last_completed_at:'2026-12-13T11:55:00Z',last_error:null};
  assert.equal(connectionHealth({...base,google:synced,googleSelected:true},now).tone,'healthy');
  assert.equal(connectionHealth({...base,google:{...synced,status:'error',last_error:'Google Ads pidió una pausa.',last_completed_at:'2026-12-12T11:55:00Z'},googleSelected:true},now).detail,'Revisá Google Ads en Integraciones.');
  assert.equal(connectionHealth({...base,google:synced,googleSelected:false},now).tone,'warning','sin cuenta elegida');
});
