import { z } from 'zod';
import { getAccount } from '../../../../../db/database';
import { deleteManualAdSpend, getConnectedMonthlySpend, listManualAdSpend, saveManualAdSpend } from '../../../../../db/ad-spend';
import { conversionFactor } from '../../../../../lib/ad-currency';
import { argentinaDay } from '../../../../../lib/local-date';
import { MANUAL_AD_CHANNELS, MANUAL_AD_CURRENCIES, MAX_MANUAL_AD_AMOUNT, manualOverlap, spreadManualAds, validManualMonth, type ConnectedMonthSpend, type ManualAdChannel } from '../../../../../lib/manual-ads';
import { ratesFor } from '../../../../../server/counted-ads';
import { HttpError, route } from '../../../../../server/http/route';

const monthBack=(month:string,back:number)=>{const date=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7))-1-back,1));return date.toISOString().slice(0,7);};

// Publicidad cargada a mano: los montos de la tienda con lo que suman hasta hoy en su moneda, y lo que ya
// traen las cuentas conectadas de cada canal y mes (para avisar si se cuenta dos veces).
export const GET=route({},async({user})=>{
  const today=argentinaDay(new Date().toISOString()),month=today.slice(0,7);
  const account=await getAccount(user.id);
  const storeCurrency=String(account?.currency||'ARS').toUpperCase();
  const [entries,connectedRows]=await Promise.all([listManualAdSpend(user.id),getConnectedMonthlySpend(user.id,`${monthBack(month,24)}-01`)]);
  const rates=await ratesFor(user.id,[...entries.map(entry=>entry.currency),...connectedRows.map(row=>row.currency)],storeCurrency);
  const spread=spreadManualAds({entries,since:'0000-01-01',until:'9999-12-31',today,storeCurrency,points:rates.points,kind:rates.kind});
  // Lo conectado se pasa a la moneda de la tienda con el dólar de mitad de mes (o de hoy, en el mes en curso): solo es para el aviso.
  const connected:ConnectedMonthSpend={};
  for(const row of connectedRows){
    const mid=`${row.month}-15`,factor=conversionFactor(row.currency||storeCurrency,storeCurrency,mid<today?mid:today,rates.points,rates.kind);
    if(factor===null)continue;
    const bucket=connected[row.month]||(connected[row.month]={});
    bucket[row.channel]=(bucket[row.channel]||0)+row.spend*factor;
  }
  return {storeCurrency,usdRate:rates.kind,today,entries:spread.entries.map(entry=>({...entry,overlap:manualOverlap(entry,connected)})),connected};
});

const Entry=z.object({month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),channel:z.enum(MANUAL_AD_CHANNELS),name:z.string().trim().max(60).nullable().optional(),currency:z.enum(MANUAL_AD_CURRENCIES),amount:z.number().positive().max(MAX_MANUAL_AD_AMOUNT)});
const Body=z.discriminatedUnion('action',[
  z.object({action:z.literal('save'),id:z.number().int().positive().optional(),entry:Entry}),
  z.object({action:z.literal('delete'),id:z.number().int().positive()}),
]);

export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_request'},async({user,body})=>{
  if(body.action==='delete'){
    if(!await deleteManualAdSpend(user.id,body.id))throw new HttpError(404,'not_found');
    return {ok:true};
  }
  const today=argentinaDay(new Date().toISOString());
  if(!validManualMonth(body.entry.month,today))throw new HttpError(400,'invalid_month');
  const result=await saveManualAdSpend(user.id,{month:body.entry.month,channel:body.entry.channel as ManualAdChannel,name:body.entry.name||null,currency:body.entry.currency,amount:Math.round(body.entry.amount*100)/100},user.clerkUserId||user.email||null,body.id);
  if(result.status==='not_found')throw new HttpError(404,'not_found');
  if(result.status==='too_many')throw new HttpError(400,'too_many_entries');
  return {ok:true,id:result.id};
});
