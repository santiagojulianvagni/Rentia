'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { useSeesProfit } from '../../app/panel/shared';
import type { ChannelBook } from '../../db/own-channels';
import { parsePercent } from '../../lib/amount-input';
import { isDirectProvider } from '../../lib/direct-sales';
import { CHANNEL_KIND_LABELS, CHANNEL_KINDS, MAX_CHANNELS, todayInArgentina, type ChannelKind } from '../../lib/own-channels';
import ChannelDetail from './own-channel-detail';
import { OwedSales, StockToDiscount } from './own-owed';
import OwnSaleForm, { type SaleDraft } from './own-sale-form';
import OwnSalesList from './own-sales-list';
import RetryNotice from './retry-notice';
import { confirmDialog } from './rp-confirm';
import RpSelect from './rp-select';
import { ChannelIcon, count, dayLabel, onlyAmount, send, type Money, type OwnData, type SaleRow } from './own-shared';
import '../../app/panel/area-envios.css';
import '../../app/panel/area-canales.css';

export type ChannelTotals={provider:string;orders:number;revenue:number;profit:number|null;pendingOrders?:number};
const leaveDays=()=>confirmDialog({title:'Tenés cambios sin guardar',message:'Si salís de acá, se pierden.',confirmLabel:'Descartar',cancelLabel:'Seguir editando',danger:true});

function NewChannel({channels,onSaved,onCancel}:{channels:ChannelBook[];onSaved:(channel:{provider:string;name:string})=>Promise<unknown>;onCancel:(()=>void)|null}) {
  const free=(kind:ChannelKind)=>!channels.some(channel=>channel.kind===kind),first=CHANNEL_KINDS.find(free)||'local';
  const suggested=(kind:ChannelKind)=>free(kind)?CHANNEL_KIND_LABELS[kind]:'';
  const [kind,setKind]=useState<ChannelKind>(first),[name,setName]=useState(suggested(first)),[cost,setCost]=useState(''),[fee,setFee]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  function choose(next:ChannelKind){if(!name.trim()||name===CHANNEL_KIND_LABELS[kind])setName(suggested(next));setKind(next);}
  async function submit(event:FormEvent) {
    event.preventDefault();
    const costPercent=parsePercent(cost),feePercent=parsePercent(fee);
    if(!name.trim()){setError('Ponele un nombre al canal.');return;}
    if(![costPercent,feePercent].every(value=>value>=0&&value<=100)){setError('Los porcentajes van de 0 a 100.');return;}
    setBusy(true);setError('');
    const {data,error:failed}=await send<{channel:{provider:string;name:string}}>('POST','/api/sales/channels',{name:name.trim(),kind,costPercent,feePercent});
    if(data)await onSaved(data.channel);else setError(failed||'');
    setBusy(false);
  }
  const percent=(label:string,value:string,set:(value:string)=>void,hint:string)=><label className="p-field"><span className="p-fieldLabel">{label}</span><span className="p-input"><input inputMode="decimal" value={value} placeholder="0" onChange={event=>set(onlyAmount(event.target.value))}/><span>%</span></span><small className="p-sub">{hint}</small></label>;
  return <form className="p-card p-oc-new" onSubmit={submit}><h2>{channels.length?'Agregar un canal':'¿Dónde vendés, además de tu tienda?'}</h2>
    <div className="p-simChips" role="group" aria-label="Tipo de canal">{CHANNEL_KINDS.map(item=><button type="button" key={item} className={kind===item?'p-on':undefined} aria-pressed={kind===item} onClick={()=>choose(item)}><ChannelIcon kind={item}/>{CHANNEL_KIND_LABELS[item]}</button>)}</div>
    <div className="p-oc-more"><label className="p-field"><span className="p-fieldLabel">Nombre</span><span className="p-input"><input value={name} maxLength={60} placeholder="Ej.: Local de Palermo" onChange={event=>setName(event.target.value)}/></span></label>
      {percent('Costo de la mercadería (opcional)',cost,setCost,'De cada $ 100 que vendés, cuánto te costó. Lo usamos si cargás el total del día.')}{percent('Comisión de cobro (opcional)',fee,setFee,'Lo que te cobran la tarjeta, el posnet o el QR.')}</div>
    {error&&<p className="p-ec-error" role="alert">{error}</p>}
    <div className="p-actions">{onCancel&&<button type="button" className="p-btn p-ghost" onClick={onCancel}>Cancelar</button>}<button className="p-btn p-primary" disabled={busy}>{busy?'Guardando…':'Agregar canal'}</button></div></form>;
}

export default function OwnChannels({query,totals,allRevenue,money,canManage,onChanged}:{query:string;totals:ChannelTotals[]|null;allRevenue:number;money:Money;canManage:boolean;onChanged:()=>Promise<unknown>}) {
  const seesProfit=useSeesProfit(),canSetUp=canManage&&seesProfit,[data,setData]=useState<OwnData|null>(null),[failed,setFailed]=useState(false),[notice,setNotice]=useState(''),[version,setVersion]=useState(0);
  const [draft,setDraft]=useState<(SaleDraft&{key:number})|null>(null),[open,setOpen]=useState<{provider:string;tab:'dias'|'planilla'|'ajustes'}|null>(null),[adding,setAdding]=useState(false),[assign,setAssign]=useState(''),[busy,setBusy]=useState(false);
  const top=useRef<HTMLDivElement>(null),dirty=useRef(false);
  const load=useCallback(async()=>{
    try {const response=await fetch('/api/sales/channels',{cache:'no-store'});if(!response.ok)throw new Error();setData(await response.json() as OwnData);setFailed(false);}
    catch{setFailed(true);}
  },[]);
  useEffect(()=>{queueMicrotask(()=>void load());},[load]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),8000);return ()=>clearTimeout(timer);},[notice]);
  const changed=async(message='')=>{setNotice(message);await load();setVersion(current=>current+1);void onChanged();};
  const markDirty=useCallback((value:boolean)=>{dirty.current=value;},[]);
  const goTop=()=>requestAnimationFrame(()=>top.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'}));
  async function start(next:SaleDraft) {
    if(dirty.current&&!await leaveDays())return;
    dirty.current=false;setOpen(null);setAdding(false);setNotice('');setDraft({...next,key:Date.now()});goTop();
  }
  async function toggle(provider:string,tab:'dias'|'planilla'|'ajustes'='dias',force=false) {
    if(dirty.current&&!await leaveDays())return;
    dirty.current=false;setOpen(current=>!force&&current?.provider===provider?null:{provider,tab});
  }
  async function remove(channel:ChannelBook) {
    const loses=[channel.sales?channel.sales===1?'1 venta':`${count(channel.sales)} ventas`:'',channel.days?channel.days===1?'1 día cargado':`${count(channel.days)} días cargados`:''].filter(Boolean).join(' y ');
    if(!await confirmDialog({title:`¿Borrar ${channel.name}?`,message:loses?`Se borra con todo lo que tiene: ${loses}. Deja de sumar en tus resultados y no se puede deshacer.`:'Todavía no tiene ventas cargadas.',confirmLabel:'Borrar canal',danger:true}))return;
    const {error}=await send('DELETE','/api/sales/channels',{id:channel.id});
    if(!error)setOpen(null);
    await changed(error||'Canal borrado.');
  }
  async function moveOld() {
    const channel=data?.channels.find(item=>item.provider===(assign||data.channels[0]?.provider));
    if(!channel)return;
    setBusy(true);
    const {data:result,error}=await send<{moved:number;left:number}>('POST','/api/sales/channels/assign',{id:channel.id});
    await changed(error||(result!.left?`Pasamos ${count(result!.moved)} días a ${channel.name}. ${count(result!.left)} quedaron afuera porque ese canal ya tenía un total esos días.`:`Listo: esas ventas ya son de ${channel.name}.`));
    setBusy(false);
  }
  const head=<div className="p-head"><div><div className="p-eyebrow">VENTAS POR FUERA DE TU TIENDA</div><h1>Otros <em>canales</em></h1><p>WhatsApp, Instagram, tu local, ferias o mayoristas: cargá esas ventas y mirá cuánto te quedó en cada uno.</p></div>{canManage&&data&&!draft&&<div className="p-actions"><button type="button" className="p-btn p-primary" onClick={()=>void start({mode:'new',sale:null})}><Plus className="p-i" aria-hidden="true"/>Cargar una venta</button></div>}</div>;
  if(!data)return <section className="p-oc">{head}{failed?<RetryNotice title="No pudimos cargar tus canales" text="Probá de nuevo en unos segundos." onRetry={()=>void load()}/>:<div className="p-card p-empty">Cargando tus canales…</div>}</section>;

  const own=(totals||[]).filter(row=>isDirectProvider(row.provider)&&row.orders>0),totalOf=(provider:string)=>own.find(row=>row.provider===provider),sum=own.reduce((all,row)=>({orders:all.orders+row.orders,revenue:all.revenue+row.revenue,profit:all.profit+(row.profit||0),missing:all.missing+(row.pendingOrders||0)}),{orders:0,revenue:0,profit:0,missing:0});
  const owes=data.owed.reduce((total,sale)=>total+sale.owed,0),share=allRevenue>0?sum.revenue/allRevenue*100:0,edit=(sale:SaleRow)=>void start({mode:'edit',sale}),repeat=(sale:SaleRow)=>void start({mode:'repeat',sale}),today=todayInArgentina();
  const taxPercent=seesProfit?data.costs.taxPercent:null;
  return <section className="p-oc" ref={top}>{head}
    <p className="p-ec-saved" role="status">{notice}</p>
    {draft&&<OwnSaleForm key={draft.key} draft={draft} data={data} money={money} onClose={()=>setDraft(null)} onSaved={async message=>{await changed(message);setDraft(null);}}/>}

    {data.channels.length>0&&<div className="p-oc-kpis">
      <div className="p-card p-kpi"><small>Vendiste por fuera</small><b className="p-mono">{money(sum.revenue)}</b><span className="p-sub">{sum.orders?sum.orders===1?'1 venta en el período':`${count(sum.orders)} ventas en el período`:'En este período no cargaste ventas'}</span></div>
      {seesProfit&&<div className="p-card p-kpi"><small>Te quedó</small><b className={`p-mono ${sum.profit<0?'p-neg':sum.profit>0?'p-pos':''}`}>{money(sum.profit)}</b><span className="p-sub">{sum.missing?sum.missing===1?'Sin contar 1 venta a la que le falta el costo':`Sin contar ${count(sum.missing)} ventas a las que les falta el costo`:'Antes de publicidad y gastos fijos'}</span></div>}
      <div className="p-card p-kpi"><small>De todo lo que vendiste</small><b className="p-mono">{`${share>0&&share<1?share.toFixed(1).replace('.',','):Math.round(share)} %`}</b><span className="p-sub">vino de estos canales</span></div>
      <div className="p-card p-kpi"><small>Te deben</small><b className={`p-mono ${owes?'p-oc-amber':''}`}>{money(owes)}</b><span className="p-sub">{owes?data.owed.length===1?'1 venta sin cobrar':`${count(data.owed.length)} ventas sin cobrar`:'Está todo cobrado'}</span></div></div>}

    {data.channels.length>0&&<section className="p-card p-oc-channels" id="tus-canales"><header><div><h2>Tus canales</h2><p>Cargá cada venta por separado o el total del día, lo que te resulte más fácil.</p></div>{canSetUp&&data.channels.length<MAX_CHANNELS&&!adding&&<button type="button" className="p-btn p-small" onClick={()=>setAdding(true)}><Plus className="p-i" aria-hidden="true"/>Agregar un canal</button>}</header>
      <ul>{data.channels.map(channel=>{const total=totalOf(channel.provider),isOpen=open?.provider===channel.provider;return <li key={channel.id} className={isOpen?'is-open':undefined}>
        <div className="p-oc-channel"><button type="button" className="p-oc-who" aria-expanded={isOpen} onClick={()=>void toggle(channel.provider)}><ChannelIcon kind={channel.kind}/><span><b translate="no">{channel.name}</b><small>{channel.last?<span>{channel.last===today?'Última venta: hoy':`Última venta: ${dayLabel(channel.last,{day:'numeric',month:'short',...(channel.last.slice(0,4)===today.slice(0,4)?{}:{year:'numeric'})})}`}</span>:<span>Todavía sin ventas</span>}{channel.repeated.length>0&&<span className="is-owed">Puede haber ventas repetidas</span>}</small></span></button>
          <span className="p-oc-money"><b className="p-mono">{money(total?.revenue||0)}</b>{total?seesProfit&&(total.profit===null?<small className="is-owed">Falta el costo</small>:<small className={total.profit>=0?'p-pos':'p-neg'}>{total.profit>=0?`Te quedó ${money(total.profit)}`:`Perdiste ${money(-total.profit)}`}</small>):<small>Sin ventas en el período</small>}</span>
          {canManage&&<span className="p-oc-load"><button type="button" className="p-btn p-small" onClick={()=>void start({mode:'new',sale:null,channel:channel.provider})}>Una venta</button><button type="button" className="p-btn p-small" onClick={()=>void toggle(channel.provider,'dias',true)}>Total del día</button></span>}
          <button type="button" className="p-iconBtn p-oc-chevron" aria-label={isOpen?`Cerrar ${channel.name}`:`Ver ${channel.name}`} aria-expanded={isOpen} onClick={()=>void toggle(channel.provider)}><ChevronDown aria-hidden="true"/></button></div>
        {isOpen&&<ChannelDetail channel={channel} start={open.tab} money={money} canManage={canManage} taxPercent={taxPercent} onChanged={changed} onDelete={()=>void remove(channel)} onDirty={markDirty}/>}</li>;})}</ul>
      {data.unassigned&&<div className="p-oc-loose"><span><b>{data.unassigned.days===1?'Hay 1 día cargado sin canal':`Hay ${count(data.unassigned.days)} días cargados sin canal`}</b><small>{`Son de antes, del ${dayLabel(data.unassigned.first,{day:'numeric',month:'short',year:'numeric'})} al ${dayLabel(data.unassigned.last,{day:'numeric',month:'short',year:'numeric'})}. Suman como venta, pero sin ganancia.`}</small></span>{canSetUp&&<><span className="p-input"><RpSelect value={assign||data.channels[0].provider} onChange={event=>setAssign(event.target.value)} aria-label="Canal para esas ventas">{data.channels.map(channel=><option key={channel.id} value={channel.provider}>{channel.name}</option>)}</RpSelect></span><button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void moveOld()}>Pasarlos a este canal</button></>}</div>}
    </section>}
    {canSetUp&&(adding||!data.channels.length&&!draft)&&<NewChannel channels={data.channels} onCancel={data.channels.length?()=>setAdding(false):null} onSaved={async channel=>{await changed(`${channel.name} ya está en tu lista.`);setAdding(false);}}/>}
    {!data.channels.length&&!canSetUp&&!draft&&<div className="p-card p-empty">{canManage?'Todavía no hay ventas por fuera de la tienda. Tocá «Cargar una venta» para empezar.':'Todavía no hay ventas por fuera de la tienda.'}</div>}

    <OwedSales owed={data.owed} money={money} canManage={canManage} onChanged={changed}/>
    <StockToDiscount stock={data.stock} canManage={canManage} onChanged={changed}/>
    {data.channels.length>0&&<OwnSalesList query={query} channels={data.channels} money={money} canManage={canManage} version={version} onEdit={edit} onRepeat={repeat} onChanged={changed}/>}
  </section>;
}
