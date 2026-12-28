'use client';

import { useEffect, useState } from 'react';
import { adCostPerSale, channelRates, payOptions, type ChannelInput, type ChannelRates, type PayOption } from '../../lib/launch-simulator';
import type { MeliListing, MeliPriceSide } from '../../lib/meli-price-calc';
import type { PaymentLine } from '../../lib/payment-costs';
import { amountFromText } from '../../lib/plain-labels';
import { salesToMatch } from '../../lib/launch-simulator';
import { argentinaDay } from '../../lib/local-date';
import { simulatedTaxRate, type TaxSetupView } from '../../lib/tax-setup';
import RpSelect from './rp-select';
import '../../app/panel/area-simuladores.css';

// Lo que comparten los simuladores: los números reales de la tienda (60 días), la tarifa de Mercado Libre, cómo
// pagan y las pestañas de la sección.
export type SimChannel=ChannelInput&{provider:string;label:string};
export type CatalogRow={provider:string;external_variant_id:string;product_name:string;sku:string|null;price:number;effective_cost:number;cost_source:string;rentia_archived:number;units_sold:number};
type Metrics={totalAdSpend?:number;meliAdSpend?:number};
export type SimulatorData={channels:SimChannel[];taxSetup:TaxSetupView|null;metrics:Metrics;catalog:CatalogRow[];lines:PaymentLine[]};

const DAY=24*60*60*1000;
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
export const plain=(text:string)=>text.toLocaleLowerCase('es-AR').normalize('NFD').replace(/[̀-ͯ]/g,'');
export const pct=(value:number|null)=>value===null?'—':`${(value*100).toFixed(1).replace('.',',')} %`;

export function useSimulatorData(reload:number):{data:SimulatorData|null;error:boolean} {
  const [data,setData]=useState<SimulatorData|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let cancelled=false;
    const today=argentinaDay(new Date().toISOString()),base=Date.parse(`${today}T00:00:00Z`),range=`start=${iso(base-60*DAY)}&end=${iso(base-DAY)}`;
    const get=(url:string)=>fetch(`${url}?${range}`,{cache:'no-store'}).then(response=>response.ok?response.json():Promise.reject(new Error(url)));
    // Sin permiso para ver Productos o Finanzas, el simulador anda igual con menos ayuda.
    Promise.all([get('/api/dashboard') as Promise<{channels?:SimChannel[];taxSetup?:TaxSetupView;metrics?:Metrics}>,get('/api/products/analytics').catch(()=>null) as Promise<{products?:CatalogRow[]}|null>,get('/api/finance/payment-costs').catch(()=>null) as Promise<{lines?:PaymentLine[]}|null>])
      .then(([dashboard,products,payments])=>{if(!cancelled){setError(false);setData({channels:(dashboard.channels||[]).filter(row=>row.orders>0&&row.revenue>0&&row.provider!=='external'),taxSetup:dashboard.taxSetup||null,metrics:dashboard.metrics||{},catalog:(products?.products||[]).filter(row=>!row.rentia_archived&&row.price>0),lines:payments?.lines||[]});}})
      .catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;};
  },[reload]);
  return {data,error};
}

// Tasas de un canal. Ventas online: el % de impuestos es el que está cargado hoy en la tienda (vale para todos los
// canales). Los locales físicos tienen su propio %, así que ahí se usa su tasa real y no se avisa.
export const taxStateOf=(data:SimulatorData,provider:string)=>data.taxSetup&&!provider.startsWith('local:')?data.taxSetup.status:null;
export function ratesOf(data:SimulatorData,provider:string,options:{example:number;addTax:boolean;pay?:string}):ChannelRates&{payOrders:number|null} {
  const row=data.channels.find(item=>item.provider===provider),real=channelRates(row)||{commissionRate:0,taxRate:0,otherRate:0,shippingPerOrder:0,marginBeforeAds:null,orders:0};
  const state=taxStateOf(data,provider),base=state?data.taxSetup!.percent/100:real.taxRate,pay=payOptions(data.lines,provider).find(item=>item.key===options.pay);
  return {...real,commissionRate:pay?pay.rate:real.commissionRate,taxRate:simulatedTaxRate(base,state,options.example,options.addTax),payOrders:pay?pay.orders:null};
}
export const adsOf=(data:SimulatorData,provider:string)=>Math.round(adCostPerSale(provider,data.metrics,data.channels));

// Tarifa oficial de Mercado Libre para un precio, con una publicación propia como referencia. Solo lectura.
const ERRORS:Record<string,string>={mercadolibre_rate_limit:'Mercado Libre nos pidió esperar un momento. Probá de nuevo en unos segundos.',mercadolibre_resource_unavailable:'Mercado Libre no encontró esta publicación. Puede estar finalizada.',mercadolibre_resource_owner:'Esta publicación no es de tu cuenta conectada.',mercadolibre_permission_missing:'Mercado Libre no dio permiso para consultar estas tarifas. Volvé a autorizar la cuenta en Integraciones.'};
export type MeliQuote={side:MeliPriceSide;listing:MeliListing;threshold:number;type:string};
const quotes=new Map<string,Promise<MeliQuote>>();
export function meliQuote(item:string,price:number,free:boolean,type:string|null):Promise<MeliQuote> {
  const params=new URLSearchParams({item,price:String(price),free:free?'1':'0',...(type?{type}:{})}),key=params.toString(),known=quotes.get(key);
  if(known)return known;
  const request=fetch(`/api/mercadolibre/price?${key}`,{cache:'no-store'}).then(async response=>{
    const body=await response.json().catch(()=>null);
    if(!response.ok)throw new Error(ERRORS[body?.error as string]||'No pudimos consultar las tarifas de Mercado Libre. Probá de nuevo en unos minutos.');
    if(!body?.connected)throw new Error('Conectá Mercado Libre para ver la tarifa de hoy.');
    // El precio de hoy de la publicación viene como «current» y puede llevar otra opción de envío: se usa solo si es el mismo precio.
    return {side:body.proposed,listing:body.listing,threshold:body.threshold,type:body.proposedType||body.listing.listingType} as MeliQuote;
  });
  quotes.set(key,request);request.catch(()=>quotes.delete(key));
  return request;
}

export type MeliReference={item:string;name:string;sku:string|null;units:number};
export function meliReferences(catalog:CatalogRow[]):MeliReference[] {
  const items=new Map<string,MeliReference>();
  for(const row of catalog) {
    const item=row.external_variant_id.split(':')[0];
    if(row.provider!=='mercadolibre'||!/^[A-Z]{3}\d+$/.test(item))continue;
    const current=items.get(item);
    if(current)current.units+=row.units_sold||0;else items.set(item,{item,name:row.product_name,sku:row.sku,units:row.units_sold||0});
  }
  return [...items.values()].sort((a,b)=>b.units-a.units);
}

export function SimulatorTabs({active,launch,price,onNavigate}:{active:'simulador'|'precio-meli';launch:boolean;price:boolean;onNavigate:(section:string)=>void}) {
  if(!launch||!price)return null;
  return <div className="p-seg p-simu-tabs" role="tablist" aria-label="Simuladores">{([['simulador','Producto nuevo'],['precio-meli','Cambiar un precio']] as const).map(([id,label])=><button type="button" role="tab" key={id} aria-selected={active===id} className={active===id?'p-on':''} onClick={()=>onNavigate(id)}>{label}</button>)}</div>;
}

export function AmountField({label,value,onChange,prefix,suffix,hint,placeholder}:{label:string;value:string;onChange:(value:string)=>void;prefix?:string;suffix?:string;hint?:string|null;placeholder?:string}) {
  return <label className="p-field"><span className="p-fieldLabel">{label}</span><span className="p-input">{prefix&&<b className="p-simAffix">{prefix}</b>}<input inputMode="decimal" value={value} placeholder={placeholder} onChange={event=>onChange(event.target.value.replace(/[^\d.,]/g,''))}/>{suffix&&<b className="p-simAffix">{suffix}</b>}</span>{hint&&<small className="p-sub">{hint}</small>}</label>;
}

// Cómo te pagan: lo que esa forma de pago costó de verdad en las ventas de este canal.
export function PayField({options,average,value,onChange,custom}:{options:PayOption[];average:number;value:string;onChange:(value:string)=>void;custom?:boolean}) {
  const chosen=options.find(option=>option.key===value);
  return <label className="p-field"><span className="p-fieldLabel">Cómo te pagan</span><span className="p-input"><RpSelect value={chosen||value==='custom'?value:'average'} onChange={event=>onChange(event.target.value)} aria-label="Cómo te pagan">
    <option value="average">{`Como siempre · ${pct(average)}`}</option>
    {options.map(option=><option key={option.key} value={option.key}>{`${option.label} · ${pct(option.rate)}`}</option>)}
    {custom&&<option value="custom">Otra cantidad de cuotas</option>}
  </RpSelect></span><small className="p-sub">{chosen?(chosen.orders===1?'Es la comisión de 1 sola venta: tomalo como una idea.':`Es la comisión real de ${chosen.orders} ventas.`):value==='custom'?'Cargá el recargo que te cobran por esas cuotas.':'Es la comisión promedio de tus ventas.'}</small></label>;
}

// Cuántas ventas hacen falta para ganar lo mismo que hoy.
export function SalesMatchNote({before,after,units}:{before:number;after:number;units:number}) {
  if(after<=0&&before>0)return <p className="p-mpsAlert"><span>Con ese precio perdés plata en cada venta: vender más no lo arregla.</span></p>;
  const match=salesToMatch(before,after,units);
  if(!match)return null;
  const percent=pct(match.percent);
  return <div className="p-simu-match">
    <p><b>{match.kind==='fewer'?`Podés vender hasta ${percent} menos y ganar lo mismo.`:`Tenés que vender ${percent} más para ganar lo mismo.`}</b></p>
    {match.units!==null&&<p className="p-sub">{match.kind==='fewer'?`En los últimos 60 días vendiste ${units} unidades: con ${match.units} ganás lo mismo.`:`En los últimos 60 días vendiste ${units} unidades: necesitás ${match.units}.`}</p>}
    <p className="p-sub">Es sin contar la publicidad.</p>
  </div>;
}
export const parseAmount=amountFromText;
