'use client';

import { useMemo, useState } from 'react';
import { Download, PackageCheck, Search } from 'lucide-react';
import RpClamp from './rp-clamp';
import { FULL_TARGETS, FULL_TARGET_DAYS, stockDepots, type Depot, type FullPlan } from '../../lib/stock-depots';
import { FULL_PLACE, OWN_PLACE, type StockLocation } from '../../lib/stock-places';
import type { StockLink } from '../../lib/inventory-plan';
import { downloadCsv, useMoney, useSeesProfit, type ProductAnalyticsRow } from '../../app/panel/shared';

// Inventario · Depósitos: dónde está cada producto y qué conviene mandar a Full de Mercado Libre.
// Rentia solo muestra y sugiere: no mueve stock ni avisa a Mercado Libre. Las cuentas están en lib/stock-depots.
const TARGET_KEY='rentia-inventory-full-days';
const OTHERS='otros';
const MAX_DEPOTS=4;
const COLORS=['#7c86ff','#e58ab5'];
const num=(value:number)=>Math.round(value).toLocaleString('es-AR');
const colorOf=(depot:Depot,index:number)=>depot.id===OWN_PLACE?'#21d4c2':depot.id===FULL_PLACE?'#f5c451':depot.id===OTHERS?'#8fa6b8':COLORS[index%COLORS.length];
const readTarget=()=>{try{const saved=Number(window.localStorage.getItem(TARGET_KEY));return (FULL_TARGETS as readonly number[]).includes(saved)?saved:FULL_TARGET_DAYS;}catch{return FULL_TARGET_DAYS;}};
const daysText=(days:number)=>days<1?'menos de 1 día':days<730?`${Math.round(days)} ${Math.round(days)===1?'día':'días'}`:'más de 2 años';

function advice(plan:FullPlan) {
  if(plan.status==='mandar')return plan.partial?`Mandá las ${num(plan.send)} u. que te quedan`:`Mandá ${num(plan.send)} u. a Full`;
  if(plan.status==='sin_deposito')return 'No tenés para mandar: hay que pedir';
  if(plan.status==='sobra')return 'Sobra en Full: no mandes más';
  if(plan.status==='sin_ventas')return plan.units>0?'No se vendió en 30 días: no mandes más':'Sin ventas en 30 días';
  return 'Vas bien';
}
const tone=(plan:FullPlan)=>plan.status==='bien'?'p-g':plan.status==='mandar'||plan.status==='sin_deposito'?'p-r':'p-a';

// Nombres de depósito que pone Rentia: son los únicos que se traducen en la planilla.
const RENTIA_NAMES=new Set(['Full de Mercado Libre','Tu depósito','Depósito','Otros depósitos']);
export default function StockDepots({rows,links,locations,paceDays}:{rows:ProductAnalyticsRow[];links:StockLink[];locations:StockLocation[];paceDays:number}) {
  const money=useMoney();
  const [target,setTarget]=useState(readTarget);
  const [query,setQuery]=useState('');
  const [onlySend,setOnlySend]=useState(false);
  const data=useMemo(()=>stockDepots(rows,links,locations,{paceDays,target}),[rows,links,locations,paceDays,target]);
  // Con muchos depósitos, los más chicos se juntan en una sola columna.
  const profit=useSeesProfit();
  const extra=data.depots.length>MAX_DEPOTS?data.depots.slice(MAX_DEPOTS-1):[];
  const main=extra.length?data.depots.slice(0,MAX_DEPOTS-1):data.depots;
  const depots:Depot[]=extra.length?[...main,{id:OTHERS,name:'Otros depósitos',units:extra.reduce((sum,item)=>sum+item.units,0),value:extra.reduce((sum,item)=>sum+item.value,0),missingCost:extra.reduce((sum,item)=>sum+item.missingCost,0)}]:main;
  const colors=new Map(depots.map((depot,index)=>[depot.id,colorOf(depot,index)]));
  const unitsIn=(places:Map<string,number>,id:string)=>id===OTHERS?extra.reduce((sum,item)=>sum+(places.get(item.id)||0),0):places.get(id)||0;
  const shown=data.rows.filter(item=>(!onlySend||item.full?.status==='mandar')&&(item.units>0||item.full)&&`${item.row.product_name} ${item.row.sku||''}`.toLowerCase().includes(query.trim().toLowerCase()));
  const save=(value:number)=>{setTarget(value);try{window.localStorage.setItem(TARGET_KEY,String(value));}catch{/* sin guardado */}};
  const exportRows=()=>downloadCsv('rentia-depositos.csv',say=>[say('Producto'),'SKU',...depots.map(depot=>RENTIA_NAMES.has(depot.name)?say(depot.name):depot.name),say('Total'),...(data.hasFull?['En Full te dura (días)','Mandar a Full'].map(say):[])],()=>shown.map(item=>[item.row.product_name,item.row.sku||'',...depots.map(depot=>unitsIn(item.places,depot.id)),item.units,...(data.hasFull?[item.full?.days==null?'':Math.round(item.full.days),item.full?.send||'']:[])]));
  const about=(id:string)=>id===OWN_PLACE?'Desde acá despachás vos':id===FULL_PLACE?'Lo guarda y lo envía Mercado Libre':id===OTHERS?'Los más chicos, juntos':'Cargado en tu tienda';

  if(data.depots.length<2)return <div className="p-card p-reveal p-op-orderEmpty"><PackageCheck aria-hidden="true"/><div><h3>{data.depots.length?'Tenés todo el stock en un solo lugar':'Todavía no hay stock para mostrar'}</h3><p className="p-sub">Si mandás productos a Full de Mercado Libre o cargás otro depósito en Tiendanube, acá vas a ver cuánto hay en cada uno y qué conviene mandar.</p></div></div>;

  return <>
    <div className="p-op-depots">{depots.map(depot=><div className="p-card p-kpi p-reveal" key={depot.id}>
      <small><i className="p-op-dot" style={{background:colors.get(depot.id)}} aria-hidden="true"/><span>{depot.name}</span></small>
      <b className="p-mono">{profit?money(depot.value):`${num(depot.units)} unidades`}</b>
      <span className="p-sub">{profit&&<><span>{`${num(depot.units)} unidades`}</span> · </>}<span>{about(depot.id)}</span>{profit&&depot.missingCost>0&&<> · <span>{`${depot.missingCost} sin costo cargado`}</span></>}</span>
    </div>)}</div>
    <div className="p-toolbar">
      <label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar producto o SKU" aria-label="Buscar producto o SKU"/></label>
      {data.hasFull&&<>
        <div className="p-tabs"><button type="button" className={onlySend?'':'p-on'} aria-pressed={!onlySend} onClick={()=>setOnlySend(false)}>Todos</button><button type="button" className={onlySend?'p-on':''} aria-pressed={onlySend} onClick={()=>setOnlySend(true)}>Para mandar a Full{data.toSend.length>0&&<span className="p-op-tabCount">{data.toSend.length}</span>}</button></div>
        <label className="p-op-fullDays"><span>En Full quiero stock para</span><select value={target} onChange={event=>save(Number(event.target.value))}>{FULL_TARGETS.map(days=><option key={days} value={days}>{`${days} días`}</option>)}</select></label>
      </>}
      <button type="button" className="p-btn" style={{marginLeft:'auto'}} onClick={exportRows}><Download className="p-i" aria-hidden="true"/>Descargar planilla</button>
    </div>
    <div className="p-tableWrap p-reveal p-op-depotTable"><table>
      <thead><tr><th>Producto</th><th>Dónde está</th>{depots.map(depot=><th className="p-r" key={depot.id}>{depot.id===FULL_PLACE?'Full':depot.name}</th>)}{data.hasFull&&<><th>En Full te dura</th><th>Qué hacer</th></>}</tr></thead>
      <tbody>{shown.map(item=><tr key={item.row.variant_id}>
        <td style={{maxWidth:280}}><RpClamp text={item.row.product_name}/><br/><small className="p-sub">{`${num(item.units)} unidades en total`}</small></td>
        <td className="p-op-whereCell"><span className="p-op-where" aria-hidden="true">{depots.map(depot=>{const units=unitsIn(item.places,depot.id);return units>0?<i key={depot.id} style={{flexGrow:units,background:colors.get(depot.id)}}/>:null;})}</span></td>
        {depots.map(depot=>{const units=unitsIn(item.places,depot.id);return <td className="p-r p-mono p-op-depotUnits" key={depot.id} data-label={depot.id===FULL_PLACE?'Full':depot.name}>{units||depot.id===FULL_PLACE&&item.full?num(units):'–'}</td>;})}
        {data.hasFull&&<><td data-label="En Full te dura" className={item.full&&item.full.days!==null?undefined:'p-op-none'}>{!item.full||item.full.days===null?<span className="p-op-small">–</span>:<span className={`p-chip ${tone(item.full)}`}>{item.full.units>0?daysText(item.full.days):'Sin stock'}</span>}</td>
        <td className="p-op-small p-op-do" style={{color:item.full?'#c8d6e2':undefined}}>{item.full?advice(item.full):'No está en Full'}</td></>}
      </tr>)}{!shown.length&&<tr><td colSpan={depots.length+(data.hasFull?4:2)} className="p-empty">{onlySend&&!data.toSend.length?'Hoy no hace falta mandar nada a Full.':'No hay productos para este filtro.'}</td></tr>}</tbody>
    </table></div>
    {data.hasFull&&<div className="p-note">Lo que dura en Full se calcula solo con tus ventas de Mercado Libre de los últimos 30 días. Rentia no ve lo que ya está viajando a Full: si mandaste algo hace poco, restalo. Lo que está en Full se suma a lo que figura en tu tienda.</div>}
  </>;
}
