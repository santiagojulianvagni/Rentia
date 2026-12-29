'use client';

import { useState } from 'react';
import type { ProductGroup } from '../../lib/product-profit';
import { argentinaDay } from '../../lib/local-date';
import { ChannelLogo, ProductPhoto, count } from './product-parts';

const FIRST=5;
const dayLabel=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'}),yearLabel=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
function dateText(at:string) {
  const day=argentinaDay(at),date=new Date(`${day}T12:00:00Z`);
  return (day.slice(0,4)===argentinaDay(new Date().toISOString()).slice(0,4)?dayLabel:yearLabel).format(date);
}

// Los que no vendieron en el período, con la plata que tienen parada en stock (lo que más hay, primero).
export default function ProductIdle({products,lastSales,money,onInventory}:{products:ProductGroup[];lastSales:Record<string,string>|null;money:(value:number)=>string;onInventory?:()=>void}) {
  const [all,setAll]=useState(false);
  if(!products.length)return null;
  const list=[...products].sort((a,b)=>b.tied-a.tied||(b.stock||0)-(a.stock||0)||a.name.localeCompare(b.name,'es')),total=list.reduce((sum,item)=>sum+item.tied,0);
  const lastOf=(item:ProductGroup)=>item.rows.map(row=>lastSales?.[row.variant_id]||'').sort().at(-1)||'';
  return <div className="p-card p-reveal p-pd-idle">
    <div className="p-cardHead"><div><span className="p-eyebrowS">LOS QUE NO SE VENDEN</span><h3>{list.length===1?'1 producto no vendió nada en el período':`${list.length} productos no vendieron nada en el período`}</h3></div>{total>0&&<div className="p-pd-tied"><small>Plata parada en su stock</small><b className="p-mono">{money(total)}</b></div>}</div>
    <ul>{(all?list:list.slice(0,FIRST)).map(item=>{const last=lastOf(item),missing=item.stock!==null&&item.stock>0&&item.tied<=0;return <li key={item.key}>
      <ProductPhoto src={item.image}/>
      <div><b translate="no">{item.name}</b><span className="p-pd-tags">{item.channels.map(channel=><ChannelLogo key={channel.provider} provider={channel.provider}/>)}<small>{!lastSales?'':last?`Última venta: ${dateText(last)}`:'Sin ventas registradas'}</small></span></div>
      <div className="p-pd-stock">{item.stock===null?<small>{item.packOf?'Usa el stock del producto suelto':'Sin stock informado'}</small>:item.stock<=0?<small>Sin stock</small>:<><b className="p-mono">{missing?'—':money(item.tied)}</b><small>{missing?'Falta su costo':item.stock===1?'1 unidad':`${count(item.stock)} unidades`}</small></>}</div>
    </li>;})}</ul>
    <div className="p-pd-idleFoot">{list.length>FIRST&&<button type="button" className="p-btn p-small" aria-expanded={all} onClick={()=>setAll(value=>!value)}>{all?'Ver menos':`Ver todos (${list.length})`}</button>}{onInventory&&total>0&&<button type="button" className="p-linkBtn" onClick={onInventory}>Ver el stock en Inventario</button>}</div>
  </div>;
}
