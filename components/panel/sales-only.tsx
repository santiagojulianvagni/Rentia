'use client';

import { useState, type ReactNode } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { salesChannelLabel } from '../../lib/sales-channels';
import type { Dashboard, ProductAnalyticsRow } from '../../app/panel/shared';
import CardTable from './card-table';
import { ChannelLogo, ProductPhoto, count } from './product-parts';
import RpChart from './rp-chart';
import '../../app/panel/area-productos.css';
import '../../app/panel/area-equipo.css';

// Lo que ve quien no tiene permiso de Finanzas: las ventas, sin la ganancia, los márgenes ni los costos (el servidor no
// los manda). Reemplaza al Dashboard y a Productos.
type Money=(value:number)=>string;
const compact=new Intl.NumberFormat('es-AR',{notation:'compact',maximumFractionDigits:1});
const day=(date:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('es-AR',{...options,timeZone:'UTC'}).format(new Date(`${date.slice(0,10)}T00:00:00Z`));

function Tile({label,value,before,money,hero}:{label:string;value:number;before:number|null;money?:Money;hero?:boolean}) {
  const show=(amount:number)=>money?money(amount):count(amount);
  return <div className={`p-card p-kpi p-reveal ${hero?'p-hero':''}`}><small>{label}</small><b className="p-mono">{show(value)}</b><span className="p-sub">{before===null?'':before===value?'Igual que en el período anterior':`Período anterior: ${show(before)}`}</span></div>;
}

export function SalesHome({dashboard,previous,period,money,sees,onNavigate,notices}:{dashboard:Dashboard|null;previous:Dashboard|null;period:string;money:Money;sees:(section:string)=>boolean;onNavigate:(section:string)=>void;notices?:ReactNode}) {
  const metrics=dashboard?.metrics,before=previous?.metrics.totalOrders?previous.metrics:null;
  const days=(dashboard?.timeline||[]).map(point=>({date:point.date,label:day(point.date,{day:'numeric',month:'short'}),detail:day(point.date,{weekday:'long',day:'numeric',month:'long'}),value:(point.storeRevenue||0)+(point.externalRevenue||0)}));
  const channels=(dashboard?.channels||[]).filter(row=>row.orders>0).sort((a,b)=>b.revenue-a.revenue),top=Math.max(1,...channels.map(row=>row.revenue));
  return <>
    <div className="p-head"><div><div className="p-eyebrow">{period}</div><h1>Tus ventas</h1><p>Cuánto se vendió, qué día y por dónde.</p></div></div>
    {notices}
    {!metrics?<div className="p-empty">Cargando las ventas…</div>:<>
      <div className="p-grid p-g3 p-eq-gap">
        <Tile label="Ventas" value={metrics.totalRevenue} before={before&&before.totalRevenue} money={money} hero/>
        <Tile label="Órdenes" value={metrics.totalOrders} before={before&&before.totalOrders}/>
        <Tile label="Venta promedio" value={metrics.totalAov} before={before&&before.totalAov} money={money}/>
      </div>
      {!metrics.totalOrders?<div className="p-empty">Todavía no hay ventas en este período.</div>:<div className="p-eq-home">
        <div className="p-card p-reveal"><div className="p-cardHead"><div><h3>Ventas por día</h3></div></div>
          {days.length>1&&<RpChart data={days} valueKey="value" type="bar" color="#21d4c2" height={240} format={value=>money(value)} axisFormat={value=>`$ ${compact.format(value)}`} name="Ventas" legend total={money(metrics.totalRevenue)}/>}</div>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><h3>Por canal</h3></div></div>
          <ul className="p-barList">{channels.map(row=><li key={row.provider}><div className="p-barLabel"><span className="p-eq-chan"><ChannelLogo provider={row.provider}/><span>{row.label||salesChannelLabel(row.provider)}</span></span><b className="p-mono">{money(row.revenue)}</b></div><div className="p-barTrack"><i style={{width:`${row.revenue/top*100}%`}}/></div><small className="p-sub">{row.orders===1?'1 orden':`${count(row.orders)} órdenes`}</small></li>)}</ul>
          {sees('ordenes')&&<button type="button" className="p-btn p-small" onClick={()=>onNavigate('ordenes')}>Ver las órdenes<ArrowRight className="p-i" aria-hidden="true"/></button>}</div>
      </div>}
    </>}
  </>;
}

const PAGE=25;
export function ProductsSold({rows,period,money}:{rows:ProductAnalyticsRow[];period:string;money:Money}) {
  const [query,setQuery]=useState(''),[shown,setShown]=useState(PAGE);
  const words=query.trim().toLowerCase(),list=rows.filter(row=>`${row.product_name} ${row.sku||''}`.toLowerCase().includes(words)).sort((a,b)=>b.units_sold-a.units_sold||b.revenue-a.revenue);
  const units=rows.reduce((sum,row)=>sum+row.units_sold,0),revenue=rows.reduce((sum,row)=>sum+row.revenue,0),best=[...rows].sort((a,b)=>b.units_sold-a.units_sold)[0];
  return <>
    <div className="p-head"><div><div className="p-eyebrow">{period}</div><h1>Productos</h1><p>Qué se vendió, cuánto y qué stock queda.</p></div></div>
    <div className="p-grid p-g3 p-eq-gap">
      <Tile label="Unidades vendidas" value={units} before={null} hero/>
      <Tile label="Ventas" value={revenue} before={null} money={money}/>
      <div className="p-card p-kpi p-reveal"><small>El más vendido</small><b className="p-eq-best" translate="no">{best?.units_sold?best.product_name:'—'}</b><span className="p-sub">{best?.units_sold?best.units_sold===1?'1 unidad':`${count(best.units_sold)} unidades`:''}</span></div>
    </div>
    <div className="p-card p-reveal">
      <div className="p-toolbar"><label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>{setQuery(event.target.value);setShown(PAGE);}} placeholder="Buscar producto o SKU" aria-label="Buscar producto o SKU"/></label></div>
      <CardTable className="p-fit p-pd-table"><table><thead><tr><th>Producto</th><th className="p-r">Precio</th><th className="p-r">Vendidos</th><th className="p-r">Ventas</th><th className="p-r">Stock</th></tr></thead>
        <tbody>{list.slice(0,shown).map(row=><tr key={row.variant_id}><td><span className="p-pd-name"><ProductPhoto src={row.image_url}/><span><b translate="no">{row.product_name}</b><span className="p-pd-tags"><ChannelLogo provider={row.provider}/>{row.sku&&<small translate="no">{row.sku}</small>}</span></span></span></td>
          <td className="p-r p-mono" data-label="Precio">{row.price>0?money(row.price):'—'}</td><td className="p-r p-mono" data-label="Vendidos">{count(row.units_sold)}</td><td className="p-r p-mono" data-label="Ventas">{money(row.revenue)}</td><td className="p-r p-mono" data-label="Stock">{row.stock===null?'—':count(row.stock)}</td></tr>)}
          {!list.length&&<tr><td colSpan={5} className="p-empty">No hay productos para mostrar.</td></tr>}</tbody></table></CardTable>
      {list.length>shown&&<button type="button" className="p-btn p-small" onClick={()=>setShown(value=>value+PAGE)}>Ver más</button>}
    </div>
  </>;
}
