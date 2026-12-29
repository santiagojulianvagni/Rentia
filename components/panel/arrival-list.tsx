'use client';

import { useState } from 'react';
import { Search } from 'lucide-react';
import RpSelect from './rp-select';
import { ARRIVAL_INFO, ARRIVAL_KEYS, MAX_SALES, nameKey, type ArrivalReport, type ArrivalSale } from '../../lib/sale-origin';
import { useSeesProfit } from '../../app/panel/shared';

// "Cada venta": por dónde llegó cada una, qué llevó y si esa persona ya había comprado. Con buscador.
const PAGE=20;
const count=(value:number)=>value.toLocaleString('es-AR');
const plain=(value:string)=>nameKey(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const matches=(sale:ArrivalSale,words:string[])=>{const text=plain([`#${sale.number||sale.id}`,sale.what,sale.arrival.label,sale.arrival.campaign,sale.arrival.ad].filter(Boolean).join(' '));return words.every(word=>text.includes(word));};

export default function ArrivalList({report,money}:{report:ArrivalReport;money:(value:number)=>string}) {
  const profit=useSeesProfit();
  const [filter,setFilter]=useState(''),[search,setSearch]=useState(''),[shown,setShown]=useState(PAGE);
  const words=plain(search).split(' ').filter(Boolean),sales=report.sales.filter(sale=>(!filter||sale.arrival.key===filter)&&matches(sale,words));
  const when=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(iso));
  return <div className="p-card p-reveal">
    <div className="p-cardHead"><div><h3>Cada venta y por dónde llegó</h3>{report.total>MAX_SALES&&<span className="p-sub">{`Mostramos las últimas ${count(MAX_SALES)}. En el Excel están todas.`}</span>}</div></div>
    <div className="p-lle-tools"><label className="p-search"><Search className="p-i" aria-hidden="true"/><input type="search" value={search} placeholder="Buscar por número, producto o campaña" aria-label="Buscar una venta" onChange={event=>{setSearch(event.target.value);setShown(PAGE);}}/></label>
      <div className="p-input p-lle-filter"><RpSelect aria-label="Por dónde llegó" value={filter} onChange={event=>{setFilter(event.target.value);setShown(PAGE);}}><option value="">Todas</option>{ARRIVAL_KEYS.filter(key=>report.rows.some(row=>row.key===key&&row.orders>0)).map(key=><option key={key} value={key}>{ARRIVAL_INFO[key].label}</option>)}</RpSelect></div></div>
    {!sales.length?<div className="p-empty">{words.length||filter?'Ninguna venta coincide con lo que buscás.':'No hay ventas para mostrar.'}</div>:<ul className="p-lle-sales">{sales.slice(0,shown).map(sale=><li key={`${sale.provider}:${sale.id}`}>
      <div><b className="p-mono">#{sale.number||sale.id}</b><small className="p-sub">{when(sale.at)}</small></div>
      <div className="p-lle-by"><b><i className="p-lle-dot" style={{background:ARRIVAL_INFO[sale.arrival.key].color}}/><span>{sale.arrival.label}</span></b>
        {(sale.arrival.ad||sale.arrival.campaign)&&<small className="p-sub" translate="no">{[sale.arrival.ad,sale.arrival.campaign].filter(Boolean).join(' · ')}</small>}
        {sale.first?<small className="p-sub"><span>La primera vez llegó por:</span> <span>{sale.first}</span></small>:sale.returning!==null&&sale.arrival.key!=='known'&&sale.arrival.key!=='renewal'?<small className="p-sub">{sale.returning?'Ya te había comprado':'Primera compra'}</small>:null}
        {sale.what&&<small className="p-lle-what" translate="no" title={sale.what}>{sale.what}</small>}</div>
      <div className="p-lle-end"><b className="p-mono">{money(sale.total)}</b>{profit&&<small className={sale.profit<0?'p-neg':'p-pos'}>{sale.costsMissing?`Te dejó ${money(sale.profit)}, falta un costo`:`Te dejó ${money(sale.profit)}`}</small>}</div>
    </li>)}</ul>}
    {sales.length>shown&&<button type="button" className="p-btn p-small p-lle-more" onClick={()=>setShown(value=>value+PAGE)}>Ver más ventas</button>}
  </div>;
}
