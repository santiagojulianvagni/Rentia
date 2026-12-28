'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useSimulatorData } from './simulator-shared';
import { useTaxChange } from './tax-notice';

const MeliPriceSimulator=dynamic(()=>import('./meli-price-simulator'));
const MeliLosingListings=dynamic(()=>import('./meli-losing-listings'));
const StorePriceSimulator=dynamic(()=>import('./store-price-simulator'));
const STORES:Record<string,string>={tiendanube:'Tiendanube',shopify:'Shopify'};

// «Cambiar un precio»: Mercado Libre con sus tarifas oficiales y la tienda online con sus comisiones reales. Se abre
// en Mercado Libre si la tienda lo tiene conectado (ahí llegan los avisos de publicaciones que pierden plata).
export default function PriceSimulator({money,meli,onConnect}:{money:(value:number)=>string;meli:boolean;onConnect:()=>void}) {
  const [reload,setReload]=useState(0);
  useTaxChange(()=>setReload(value=>value+1));
  const {data,error}=useSimulatorData(reload);
  const [picked,setPicked]=useState<string|null>(null);
  const stores=Object.keys(STORES).filter(provider=>data?.catalog.some(row=>row.provider===provider));
  const options=[...(meli?['mercadolibre']:[]),...stores],provider=picked&&options.includes(picked)?picked:options[0];
  return <>
    <div className="p-head"><div><div className="p-eyebrow">CAMBIAR UN PRECIO</div><h1 data-i18n-group="">Simulador de <em>precio</em></h1><p>Elegí un producto, probá otro precio y mirá cuánto te queda de verdad y cuánto tenés que vender para ganar lo mismo. No cambia nada en tu tienda.</p></div></div>
    {options.length>1&&<div className="p-simChips p-simu-channels" role="group" aria-label="Canal">{options.map(id=><button type="button" key={id} className={provider===id?'p-on':undefined} aria-pressed={provider===id} onClick={()=>setPicked(id)}>{STORES[id]||'Mercado Libre'}</button>)}</div>}
    {provider==='mercadolibre'?<><MeliLosingListings money={money}/><MeliPriceSimulator money={money} onConnect={onConnect}/></>
      :data&&provider?<StorePriceSimulator key={provider} data={data} provider={provider} label={STORES[provider]} money={money}/>
      :<div className="p-card p-empty">{error?'No pudimos cargar tus costos de los últimos 60 días. Probá de nuevo en unos minutos.':data?'Conectá tu tienda para probar precios con tus números.':'Buscando tus costos reales…'}</div>}
  </>;
}
