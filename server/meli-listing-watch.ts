// Tarifas de las publicaciones de Mercado Libre y el "Avisame" de Publicaciones que pierden plata.
// - Todos los días (tarea diaria) Rentia consulta la tarifa de las publicaciones más vendidas y de
//   las que tienen "Avisame": si Mercado Libre cambió el % de cargo, queda anotado.
// - A quien prendió "Avisame" le llega un mail cuando una publicación pasa a perder plata o cuando
//   Mercado Libre le cambia la tarifa. Cada aviso sale una sola vez (email_log).
// Solo lectura en Mercado Libre: no cambia nada en las publicaciones.

import {getMeliCredentials,getMeliListingFees,markMeliListingChecked,meliListingsToCheck,meliListingWatchUsers,meliUsersForListingFees,saveMeliListingFee,saveMeliListingStates} from '../db/mercadolibre';
import {parseMeliListing} from '../lib/meli-price';
import {parseSaleFee} from '../lib/meli-price-calc';
import {MeliClient,MeliError} from '../lib/mercadolibre-sync';
import {meliListings,type ListingSource} from '../lib/meli-listing-profit';
import {feeChangePerSale,feePct,listingTypeShort,losingTransitions,watches,type FeeRow} from '../lib/meli-listing-fees';
import {argentinaDay} from '../lib/local-date';
import {notifyMany,storeName,type NoticeKey,type Sender} from '../lib/notifications';
import {sendEmail} from '../lib/email/send';
import {APP_URL,render,type Block,type Email} from '../lib/email/templates';
import {productAnalytics} from './product-analytics';
import {dashboardPayload} from './dashboard-payload';

const DAY=24*60*60*1000;
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);

// Consulta la tarifa de hoy de hasta `limit` publicaciones sin revisar en las últimas 20 horas.
// Por publicación: el ítem (precio, tipo y categoría) y la tarifa a ese precio (2 consultas).
export async function refreshMeliListingFees(userId:string,options:{now?:Date;limit?:number;deadline?:number}={}) {
  const now=options.now||new Date();
  const connection=await getMeliCredentials(userId);
  if(!connection)return {checked:0,changed:0,skipped:'not_connected'};
  const items=await meliListingsToCheck(userId,new Date(now.getTime()-60*DAY).toISOString(),new Date(now.getTime()-20*3600000).toISOString(),options.limit??25);
  const deadline=options.deadline??now.getTime()+40_000;
  const client=new MeliClient(userId,connection.external_store_id,deadline);
  let checked=0,changed=0;
  for(const item of items) {
    if(Date.now()>deadline-3000)break;
    try {
      const listing=parseMeliListing(await client.get(`/items/${item}`),connection.external_store_id);
      const query=new URLSearchParams({price:String(listing.price),currency_id:listing.currency,listing_type_id:listing.listingType});
      if(listing.categoryId)query.set('category_id',listing.categoryId);
      if(listing.logisticType)query.set('logistic_type',listing.logisticType);
      if(listing.mode)query.set('shipping_mode',listing.mode);
      const fee=parseSaleFee(await client.get(`/sites/${listing.site}/listing_prices?${query}`),listing.listingType);
      const saved=await saveMeliListingFee(userId,{item:listing.id,listingType:listing.listingType,categoryId:listing.categoryId,price:listing.price,percentage:fee?.percentage??null},now.toISOString());
      checked++;if(saved.changed)changed++;
    } catch (error) {
      // Mercado Libre pidió esperar o hay que volver a autorizar: se sigue mañana.
      if(error instanceof MeliError&&['mercadolibre_rate_limit','mercadolibre_reauthorize','mercadolibre_connection_changed'].includes(error.code))break;
      if(Date.now()>deadline-3000)break;
      // Otra falla de esa publicación (no es de la cuenta, se borró): se marca revisada para que no se
      // lleve el cupo de consultas todos los días.
      await markMeliListingChecked(userId,item,now.toISOString()).catch(()=>undefined);
    }
  }
  return {checked,changed};
}

type LosingItem={id:string;title:string;net:number};
type FeeItem={id:string;title:string;type:string|null;from:number;to:number;perSale:number};
const pesos=(amount:number)=>`${amount<0?'−':''}$ ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:0}).format(Math.abs(amount))}`;
const firstName=(name:string|null|undefined)=>(name||'').trim().split(/\s+/)[0]||'';

export function meliListingAlertEmail(input:{ownerName:string|null;storeName:string;losing:LosingItem[];fees:FeeItem[]}):Email {
  const {losing,fees}=input;
  const blocks:Block[]=[];
  const subject=losing.length?losing.length===1?`«${losing[0].title}» empezó a perder plata en Mercado Libre`:`${losing.length} publicaciones de Mercado Libre empezaron a perder plata`
    :fees.length===1?`Mercado Libre cambió la tarifa de «${fees[0].title}»`:`Mercado Libre cambió la tarifa de ${fees.length} publicaciones`;
  if(losing.length) {
    blocks.push({kind:'box',tone:'warn',title:losing.length===1?'Pasó a perder plata':`${losing.length} pasaron a perder plata`,text:'Con las ventas de los últimos 60 días, lo que cobrás ya no cubre el cargo de Mercado Libre, el envío, tu costo, los impuestos y la publicidad.'});
    blocks.push({kind:'rows',rows:losing.slice(0,8).map(item=>[item.title,`${pesos(item.net)} por venta`] as [string,string])});
  }
  if(fees.length) {
    blocks.push({kind:'p',text:fees.length===1?`Mercado Libre cambió el cargo por venta de esta publicación de ${input.storeName}:`:`Mercado Libre cambió el cargo por venta de estas publicaciones de ${input.storeName}:`});
    blocks.push({kind:'rows',rows:fees.slice(0,8).map(item=>[`${item.title}${item.type?` (${item.type})`:''}`,`${feePct(item.from)} → ${feePct(item.to)} · ${item.perSale<0?`${pesos(-item.perSale)} menos`:`${pesos(item.perSale)} más`} por venta`] as [string,string])});
  }
  return {subject,...render({
    preheader:'Abrí Rentia para ver el precio mínimo sin perder, con la tarifa de hoy.',eyebrow:'Mercado Libre',title:subject,greeting:firstName(input.ownerName)?`¡Hola, ${firstName(input.ownerName)}!`:'¡Hola!',blocks,
    cta:{label:'Ver mis publicaciones',url:`${APP_URL}/panel?section=precio-meli`},
    note:'Te llega porque prendiste «Avisame» en Publicaciones que pierden plata. Lo podés apagar ahí mismo.',
  })};
}

// Cómo está cada publicación, igual que la pantalla: 60 días hasta ayer, con la publicidad de Mercado
// Ads y los impuestos de la tienda.
type Listing={id:string;name:string;state:string;perSale:{net:number}};
async function currentListings(userId:string,range:string):Promise<Listing[]> {
  const [analytics,dashboard]=await Promise.all([productAnalytics(userId,new URL(`https://rentia.local/api/products/analytics?${range}`)),dashboardPayload(userId,new URL(`https://rentia.local/api/dashboard?${range}`))]);
  const adSpend=Math.max(0,Number((dashboard.channels as Array<{provider:string;adSpend?:number}>).find(channel=>channel.provider==='mercadolibre')?.adSpend||0));
  const setup=dashboard.taxSetup as {status:string;percent:number}|null;
  const taxRate=setup?setup.status==='loaded'?Math.max(0,setup.percent)/100:0:null;
  return meliListings((analytics as {products:ListingSource[]}).products,{adSpend,withAds:true,withTax:true,taxRate}).listings;
}

// Manda el aviso de lo nuevo a quien lo pidió. options.listings reemplaza el cálculo (pruebas).
export async function meliListingNotices(userId:string,options:{now?:Date;send?:Sender;listings?:(userId:string,range:string)=>Promise<Listing[]>}={}) {
  const now=options.now||new Date();
  const rows=await getMeliListingFees(userId);
  if(!rows.some(row=>row.notify))return {sent:false,reason:'not_watching'};
  const today=argentinaDay(now.toISOString()),base=Date.parse(`${today}T00:00:00Z`),range=`start=${iso(base-60*DAY)}&end=${iso(base-DAY)}`;
  const result={listings:await (options.listings||currentListings)(userId,range)};
  const previous=new Map(rows.map(row=>[row.item_id,row.last_state]));
  const {started,states}=losingTransitions(previous,result.listings);
  await saveMeliListingStates(userId,states,now.toISOString());
  const byId=new Map(result.listings.map(item=>[item.id,item]));
  const losing=started.filter(id=>watches(rows,id)).map(id=>({id,title:byId.get(id)!.name,net:byId.get(id)!.perSale.net}));
  // Cambios de tarifa de los últimos 3 días (los más viejos ya se vieron en el panel).
  const fees=rows.filter((row:FeeRow)=>row.item_id!=='*'&&row.fee_changed_at&&row.previous_fee_rate!==null&&row.fee_rate!==null&&now.getTime()-Date.parse(row.fee_changed_at)<3*DAY&&watches(rows,row.item_id))
    .map(row=>({id:row.item_id,ref:`${row.item_id}:${row.fee_changed_at}`,title:byId.get(row.item_id)?.name||row.item_id,type:listingTypeShort(row.listing_type),from:row.previous_fee_rate!,to:row.fee_rate!,perSale:feeChangePerSale(row)}));
  const keys:NoticeKey[]=[...losing.map(item=>({kind:'meli_listing_losing',ref:`${item.id}:${today}`})),...fees.map(item=>({kind:'meli_fee_change',ref:item.ref}))];
  if(!keys.length)return {sent:false,reason:'nothing_new'};
  return notifyMany(userId,keys,(account,fresh)=>{
    const refs=new Set(fresh.map(key=>`${key.kind}|${key.ref}`));
    const freshLosing=losing.filter(item=>refs.has(`meli_listing_losing|${item.id}:${today}`)),freshFees=fees.filter(item=>refs.has(`meli_fee_change|${item.ref}`));
    if(!freshLosing.length&&!freshFees.length)return null;
    return meliListingAlertEmail({ownerName:account.owner_name,storeName:storeName(account),losing:freshLosing,fees:freshFees});
  },options.send||sendEmail);
}

// Tarea diaria, con un tope de tiempo total (corre dentro de la tarea diaria general, al final):
// - Tarifas: hasta 30 segundos, de a 10 publicaciones y 8 segundos por tienda, empezando por las tiendas que
//   hace más tiempo que no se revisan. Así todas van pasando, aunque un día no entren todas.
// - Avisos: con lo que queda hasta los 50 segundos; las tiendas que no entran van primeras mañana.
export async function dailyMeliListingWatch(now=new Date(),send:Sender=sendEmail,options:{budget?:number;feesBudget?:number}={}) {
  const start=Date.now(),deadline=start+(options.budget??50_000),feesDeadline=start+(options.feesBudget??30_000);
  const fees={checked:0,changed:0,stores:0};
  for(const userId of await meliUsersForListingFees()) {
    if(Date.now()>feesDeadline-3000)break;
    const result=await refreshMeliListingFees(userId,{now,limit:10,deadline:Math.min(feesDeadline,Date.now()+8_000)}).catch(()=>({checked:0,changed:0}));
    fees.checked+=result.checked;fees.changed+=result.changed;fees.stores++;
  }
  let sent=0,watched=0,pending=0;
  for(const userId of await meliListingWatchUsers()) {
    if(Date.now()>deadline-8000){pending++;continue;}
    watched++;
    const result=await meliListingNotices(userId,{now,send}).catch(()=>({sent:false}));
    if(result.sent)sent++;
  }
  return {...fees,sent,watched,pending};
}
