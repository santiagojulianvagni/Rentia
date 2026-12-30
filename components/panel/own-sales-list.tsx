'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Pencil, Repeat2, Search, Trash2, X } from 'lucide-react';
import { useSeesProfit } from '../../app/panel/shared';
import { argentinaDay } from '../../lib/local-date';
import { salesChannelLabel } from '../../lib/sales-channels';
import RetryNotice from './retry-notice';
import { confirmDialog } from './rp-confirm';
import RpSelect from './rp-select';
import { ChannelIcon, count, dayLabel, send, type Money, type SaleRow } from './own-shared';

type Page={sales:SaleRow[];total:number;amount:number;page:number;pages:number};
const items=(sale:SaleRow)=>sale.items.filter(item=>item.variantId||item.provider);

// Las ventas que cargaste de a una: buscar, corregir, repetir o borrar.
export default function OwnSalesList({query,channels,money,canManage,version,onEdit,onRepeat,onChanged}:{query:string;channels:Array<{provider:string;name:string}>;money:Money;canManage:boolean;version:number;onEdit:(sale:SaleRow)=>void;onRepeat:(sale:SaleRow)=>void;onChanged:(message:string)=>Promise<unknown>}) {
  const seesProfit=useSeesProfit(),[text,setText]=useState(''),[search,setSearch]=useState(''),[channel,setChannel]=useState(''),[everything,setEverything]=useState(true);
  const [data,setData]=useState<Page|null>(null),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),latest=useRef(0);
  useEffect(()=>{const timer=setTimeout(()=>setSearch(text.trim()),300);return ()=>clearTimeout(timer);},[text]);
  const load=useCallback(async(page:number,before:SaleRow[]=[])=>{
    const ticket=++latest.current;
    try {
      const response=await fetch(`/api/sales/direct?${query}&${new URLSearchParams({q:search,canal:channel,pagina:String(page),...(everything?{}:{periodo:'1'})})}`,{cache:'no-store'});
      if(!response.ok)throw new Error();
      const result=await response.json() as Page;
      if(ticket!==latest.current)return;
      setData({...result,sales:[...before,...result.sales.filter(sale=>!before.some(old=>old.id===sale.id))]});setFailed(false);
    }catch{if(ticket===latest.current)setFailed(true);}
  },[query,search,channel,everything]);
  useEffect(()=>{queueMicrotask(()=>void load(1));},[load,version]);
  async function remove(sale:SaleRow) {
    const back=[...new Set((sale.discounted||[]).map(salesChannelLabel))];
    if(!await confirmDialog({title:`¿Borrar la venta ${sale.number}?`,message:back.length?`Deja de sumar en tu resumen. Ya la habías descontado del stock: volvé a sumar esas unidades en ${back.join(' y ')}.`:'Deja de sumar en tu resumen. No se puede deshacer.',confirmLabel:'Borrar',danger:true}))return;
    setBusy(true);setError('');
    const {error:problem}=await send('DELETE','/api/sales/direct',{id:sale.id});
    if(problem)setError(problem);else await onChanged(`Venta ${sale.number} borrada.`);
    setBusy(false);
  }
  const filtered=Boolean(search||channel||!everything);
  return <section className="p-card p-oc-sales" id="ventas-sueltas"><header><div><h2>Ventas cargadas de a una</h2>{data&&data.total>0&&<p>{data.total===1?`1 venta por ${money(data.amount)}`:`${count(data.total)} ventas por ${money(data.amount)}`}</p>}</div></header>
    <div className="p-oc-filters"><label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={text} onChange={event=>setText(event.target.value)} placeholder="Cliente, producto, nota o número" aria-label="Buscar una venta"/>{text&&<button type="button" className="p-iconBtn p-sm" aria-label="Borrar la búsqueda" onClick={()=>setText('')}><X aria-hidden="true"/></button>}</label>
      {channels.length>1&&<span className="p-input"><RpSelect value={channel} onChange={event=>setChannel(event.target.value)} aria-label="Canal">{[<option key="" value="">Todos los canales</option>,...channels.map(item=><option key={item.provider} value={item.provider}>{item.name}</option>)]}</RpSelect></span>}
      <div className="p-seg" role="group" aria-label="Fechas"><button type="button" className={everything?'p-on':''} aria-pressed={everything} onClick={()=>setEverything(true)}>Todas las fechas</button><button type="button" className={everything?'':'p-on'} aria-pressed={!everything} onClick={()=>setEverything(false)}>Este período</button></div></div>
    {error&&<p className="p-ec-error" role="alert">{error}</p>}
    {failed&&!data?<RetryNotice title="No pudimos cargar tus ventas" onRetry={()=>void load(1)}/>:!data?<div className="p-empty">Cargando tus ventas…</div>:!data.sales.length?<div className="p-empty">{filtered?'Ninguna venta coincide con lo que buscás.':'Todavía no cargaste ventas de a una.'}</div>:<ul className="p-oc-list">{data.sales.map(sale=>{const products=items(sale);return <li key={sale.id}>
      <ChannelIcon kind={sale.provider}/>
      <div className="p-oc-info"><b>{products.length?<span translate="no">{products.map(item=>`${item.quantity>1?`${item.quantity} × `:''}${item.name}${item.variant?` (${item.variant})`:''}`).join(', ')}</span>:'Venta sin detalle de productos'}</b>
        <small><span>{sale.number}</span><span>{dayLabel(argentinaDay(sale.createdAt),{day:'numeric',month:'short',year:'numeric'})}</span><span translate="no">{channels.find(item=>item.provider===sale.provider)?.name||salesChannelLabel(sale.provider)}</span>{sale.customer&&<span translate="no">{sale.customer}</span>}{sale.payment&&!sale.pending&&<span>{sale.payment}</span>}{sale.discount>0&&<span>{`Descuento de ${money(sale.discount)}`}</span>}</small>
        {sale.note&&<small className="p-oc-note" translate="no">{sale.note}</small>}</div>
      <div className="p-oc-money"><b className="p-mono">{money(sale.total)}</b>{sale.pending?<small className="is-owed">{`Te debe ${money(sale.owed)}`}</small>:seesProfit&&(sale.costMissing?<small className="is-owed">Falta el costo</small>:typeof sale.profit==='number'&&<small className={sale.profit>=0?'p-pos':'p-neg'}>{sale.profit>=0?`Te quedó ${money(sale.profit)}`:`Perdiste ${money(-sale.profit)}`}</small>)}</div>
      {canManage&&<div className="p-oc-tools"><button type="button" className="p-iconBtn" disabled={busy} aria-label={`Corregir la venta ${sale.number}`} title="Corregir" onClick={()=>onEdit(sale)}><Pencil aria-hidden="true"/></button><button type="button" className="p-iconBtn" disabled={busy} aria-label={`Repetir la venta ${sale.number}`} title="Repetir" onClick={()=>onRepeat(sale)}><Repeat2 aria-hidden="true"/></button><button type="button" className="p-iconBtn" disabled={busy} aria-label={`Borrar la venta ${sale.number}`} title="Borrar" onClick={()=>void remove(sale)}><Trash2 aria-hidden="true"/></button></div>}</li>;})}</ul>}
    {data&&data.page<data.pages&&<button type="button" className="p-btn p-small p-oc-next" disabled={busy} onClick={async()=>{setBusy(true);await load(data.page+1,data.sales);setBusy(false);}}>Ver más ventas</button>}
  </section>;
}
