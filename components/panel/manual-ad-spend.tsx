'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react';
import type { UsdRateKind } from '../../lib/ad-currency';
import { MANUAL_AD_CHANNELS, manualChannelLabels, parseAmountInput, daysInMonth, type ManualAdChannel, type ManualAdCurrency, type SpreadEntry } from '../../lib/manual-ads';
import { confirmDialog } from './rp-confirm';
import '../../app/panel/area-publicidad.css';

// Publicidad cargada a mano: lo que la tienda pagó en publicidad que Rentia no trae sola. Se carga por mes,
// se reparte parejo entre los días del mes (hasta hoy) y se resta de la ganancia como cualquier otra cuenta.
export const AD_SPEND_EVENT='rentia:ad-spend-change';
export function notifyAdSpendChange() {if(typeof window!=='undefined')window.dispatchEvent(new Event(AD_SPEND_EVENT));}
export function useAdSpendChange(callback:()=>void) {
  const latest=useRef(callback);
  useEffect(()=>{latest.current=callback;});
  useEffect(()=>{
    const listener=()=>latest.current();
    window.addEventListener(AD_SPEND_EVENT,listener);
    return ()=>window.removeEventListener(AD_SPEND_EVENT,listener);
  },[]);
}

type Entry=SpreadEntry&{overlap:number};
export type ManualAdsData={storeCurrency:string;usdRate:UsdRateKind;today:string;entries:Entry[];connected:Record<string,Partial<Record<ManualAdChannel,number>>>};

export function useManualAds(enabled=true) {
  const [data,setData]=useState<ManualAdsData|null>(null);
  const [failed,setFailed]=useState(false);
  const load=useCallback(()=>fetch('/api/ads/spend/manual',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<ManualAdsData>:Promise.reject(new Error('failed'))).then(result=>{setData(result);setFailed(false);}).catch(()=>setFailed(true)),[]);
  useEffect(()=>{if(enabled)void load();},[enabled,load]);
  useAdSpendChange(()=>{if(enabled)void load();});
  return {data,failed,reload:load};
}

const monthLabel=(month:string)=>new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-01T12:00:00Z`));
export const rateWords:Record<UsdRateKind,string>={tarjeta:'el dólar tarjeta',oficial:'el dólar oficial',mep:'el dólar MEP'};
export const inCurrency=(value:number,currency:string)=>{try{return new Intl.NumberFormat('es-AR',{style:'currency',currency:currency||'ARS',minimumFractionDigits:currency==='USD'?2:0,maximumFractionDigits:currency==='USD'?2:0}).format(value);}catch{return Math.round(value).toLocaleString('es-AR');}};
const shortChannel:Record<ManualAdChannel,string>={meta:'Meta',google:'Google',tiktok:'TikTok',mercadolibre:'Mercado Libre',otra:'Otra'};
const monthsUpTo=(today:string,count=24)=>Array.from({length:count},(_,index)=>{const date=new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7))-1-index,1));return date.toISOString().slice(0,7);});

type Draft={id?:number;month:string;channel:ManualAdChannel;name:string;currency:ManualAdCurrency;amount:string};
const draftOf=(entry:Entry)=>({id:entry.id,month:entry.month,channel:entry.channel,name:entry.name||'',currency:entry.currency,amount:String(entry.amount).replace('.',',')});

// Formulario para cargar o cambiar un monto. Avisa si ese mes ya trae gasto de una cuenta conectada del mismo canal.
export function ManualAdForm({today,initial,connected,money,onSaved,onCancel}:{today:string;initial?:Partial<Draft>;connected:ManualAdsData['connected'];money:(value:number)=>string;onSaved:()=>void;onCancel:()=>void}) {
  const months=monthsUpTo(today);
  const [draft,setDraft]=useState<Draft>({month:initial?.month&&months.includes(initial.month)?initial.month:months[0],channel:initial?.channel||'meta',name:initial?.name||'',currency:initial?.currency||'ARS',amount:initial?.amount||'',id:initial?.id});
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');
  const overlap=draft.channel==='otra'?0:Number(connected[draft.month]?.[draft.channel]||0);
  const current=draft.month===today.slice(0,7);
  async function submit(event:FormEvent) {
    event.preventDefault();
    const amount=parseAmountInput(draft.amount);
    if(amount===null){setMessage(draft.amount.trim()&&!/^[\s$US0.,-]*$/i.test(draft.amount)?'Revisá el número: escribí los miles con punto y los centavos con coma, por ejemplo 1.500,50.':'Escribí un monto mayor a cero, por ejemplo 250.000.');return;}
    setSaving(true);setMessage('');
    try {
      const response=await fetch('/api/ads/spend/manual',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'save',...(draft.id?{id:draft.id}:{}),entry:{month:draft.month,channel:draft.channel,name:draft.name.trim()||null,currency:draft.currency,amount}})});
      const result=await response.json().catch(()=>({})) as {error?:string};
      if(!response.ok){setMessage(response.status===403?'No tenés permiso para cambiar esto. Pedíselo al dueño de la tienda.':result.error==='too_many_entries'?'Llegaste al máximo de montos cargados. Borrá alguno viejo para sumar otro.':result.error==='invalid_month'?'Elegí un mes que ya haya empezado.':'No pudimos guardarlo. Probá de nuevo en unos minutos.');return;}
      notifyAdSpendChange();onSaved();
    } catch {setMessage('No pudimos guardarlo. Probá de nuevo en unos minutos.');}
    finally {setSaving(false);}
  }
  return <form className="p-pg-manForm" onSubmit={event=>void submit(event)}>
    <div className="p-pg-manFields">
      <label><span>Mes</span><span className="p-input"><select value={draft.month} disabled={saving} onChange={event=>setDraft({...draft,month:event.target.value})}>{months.map(month=><option key={month} value={month}>{monthLabel(month)}</option>)}</select></span></label>
      <label><span>Dónde</span><span className="p-input"><select value={draft.channel} disabled={saving} onChange={event=>setDraft({...draft,channel:event.target.value as ManualAdChannel})}>{MANUAL_AD_CHANNELS.map(channel=><option key={channel} value={channel}>{manualChannelLabels[channel]}</option>)}</select></span></label>
      <label><span>Nombre <small className="p-pg-sub">(opcional)</small></span><span className="p-input"><input value={draft.name} maxLength={60} disabled={saving} onChange={event=>setDraft({...draft,name:event.target.value})} placeholder="Ej.: cuenta anterior, influencer"/></span></label>
      <label><span>Moneda</span><span className="p-seg" role="group" aria-label="Moneda">{(['ARS','USD'] as ManualAdCurrency[]).map(currency=><button type="button" key={currency} disabled={saving} className={draft.currency===currency?'p-on':''} aria-pressed={draft.currency===currency} onClick={()=>setDraft({...draft,currency})}>{currency==='ARS'?'Pesos':'Dólares'}</button>)}</span></label>
      <label><span>Cuánto pagaste en el mes</span><span className="p-input"><span>{draft.currency==='USD'?'US$':'$'}</span><input value={draft.amount} disabled={saving} inputMode="decimal" placeholder="0" onChange={event=>setDraft({...draft,amount:event.target.value.replace(/[^0-9.,]/g,'')})} aria-label="Monto del mes"/></span></label>
    </div>
    {current&&<p className="p-pg-sub" style={{margin:'10px 0 0'}}>Es el mes en curso: repartimos el monto parejo entre los {daysInMonth(draft.month)} días del mes y sumamos solo los que ya pasaron.</p>}
    {draft.currency==='USD'&&<p className="p-pg-sub" style={{margin:'6px 0 0'}}>Pasamos cada día a pesos con el dólar de ese mismo día, como las cuentas conectadas.</p>}
    {overlap>0&&<p className="p-pg-warn" role="status"><TriangleAlert aria-hidden="true"/>En {monthLabel(draft.month)} ya sumamos {money(overlap)} de {shortChannel[draft.channel]} desde tu cuenta conectada. Cargá acá solo lo que pagaste por fuera de esa cuenta, así no se cuenta dos veces.</p>}
    <div className="p-pg-actions" style={{marginTop:12}}>
      <button type="submit" className="p-btn p-primary p-small" disabled={saving}>{saving?'Guardando…':draft.id?'Guardar cambios':'Sumar esta publicidad'}</button>
      <button type="button" className="p-btn p-small" disabled={saving} onClick={onCancel}>Cancelar</button>
      {message&&<span className="p-pg-sub" role="status">{message}</span>}
    </div>
  </form>;
}

// Publicidad · la lista de montos cargados a mano, para ver, cambiar o borrar.
export default function ManualAdSpend({canManage,money,onChanged}:{canManage:boolean;money:(value:number)=>string;onChanged?:()=>void}) {
  const {data,failed,reload}=useManualAds();
  const [editing,setEditing]=useState<'new'|number|null>(null);
  const [busy,setBusy]=useState<number|null>(null);
  const [message,setMessage]=useState('');
  const saved=()=>{setEditing(null);setMessage('');void reload();onChanged?.();};
  async function remove(entry:Entry) {
    const ok=await confirmDialog({title:'¿Borrar esta publicidad?',message:`${monthLabel(entry.month)} · ${entry.name||shortChannel[entry.channel]}: ${inCurrency(entry.amount,entry.currency)}. Deja de restarse de tu ganancia.`,confirmLabel:'Borrar',danger:true});
    if(!ok)return;
    setBusy(entry.id);setMessage('');
    try {
      const response=await fetch('/api/ads/spend/manual',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'delete',id:entry.id})});
      if(!response.ok){setMessage(response.status===403?'No tenés permiso para cambiar esto. Pedíselo al dueño de la tienda.':'No pudimos borrarla. Probá de nuevo en unos minutos.');return;}
      notifyAdSpendChange();await reload();onChanged?.();
    } catch {setMessage('No pudimos borrarla. Probá de nuevo en unos minutos.');}
    finally {setBusy(null);}
  }
  const entries=data?.entries||[];
  const form=(initial?:Partial<Draft>)=>data&&<ManualAdForm today={data.today} initial={initial} connected={data.connected} money={money} onSaved={saved} onCancel={()=>{setEditing(null);setMessage('');}}/>;
  return <div className="p-card p-reveal p-pg-manual">
    <div className="p-cardHead"><div><span className="p-eyebrowS">PUBLICIDAD QUE RENTIA NO TRAE SOLA</span><h3>Publicidad cargada a mano</h3><span className="p-sub">Sumá lo que pagaste en publicidad que Rentia no conecta: otra plataforma, otra cuenta o un mes que falta. Se resta de la ganancia de ese mes, repartida parejo entre sus días.</span></div>
      {canManage&&data&&editing===null&&<button type="button" className="p-btn p-small" onClick={()=>setEditing('new')}><Plus className="p-i" aria-hidden="true"/> Cargar publicidad</button>}</div>
    {failed&&!data&&<p className="p-pg-sub" role="alert">No pudimos traer la publicidad cargada a mano. Recargá la página para intentar de nuevo.</p>}
    {editing==='new'&&form()}
    {data&&!entries.length&&editing===null&&<p className="p-pg-sub" style={{margin:'4px 0 0'}}>Todavía no cargaste publicidad a mano.</p>}
    {entries.length>0&&<div className="p-tableWrap p-fit" style={{marginTop:editing==='new'?14:4}}><table className="p-pg-manTable">
      <thead><tr><th>Mes</th><th>Dónde</th><th className="p-r">Lo que cargaste</th><th className="p-r">Resta de tu ganancia</th>{canManage&&<th className="p-r" aria-label="Acciones"/>}</tr></thead>
      <tbody>{entries.map(entry=>{
        const notes=[entry.days<entry.totalDays?(entry.days?`hasta hoy: ${entry.days} de ${entry.totalDays} días`:'empieza a sumar mañana'):'',entry.converted&&entry.spend>0?`con ${rateWords[data!.usdRate]} de cada día`:'',entry.missingDays?`faltan cotizaciones de ${entry.missingDays} ${entry.missingDays===1?'día':'días'}`:''].filter(Boolean).join(' · ');
        return editing===entry.id?<tr key={entry.id}><td colSpan={canManage?5:4}>{form(draftOf(entry))}</td></tr>:<tr key={entry.id}>
          <td className="p-pg-mMonth">{monthLabel(entry.month)}</td>
          <td className="p-pg-mWhere"><b>{entry.name||shortChannel[entry.channel]}</b>{entry.name&&<><br/><small className="p-sub">{shortChannel[entry.channel]}</small></>}
            {entry.overlap>0&&<span className="p-pg-warn p-pg-warnSm"><TriangleAlert aria-hidden="true"/>Ese mes ya sumamos {money(entry.overlap)} de tu cuenta conectada de {shortChannel[entry.channel]}. Si es la misma publicidad, se cuenta dos veces.</span>}</td>
          <td className="p-r p-mono p-pg-mAmount"><small className="p-pg-mLabel">Cargaste </small>{inCurrency(entry.amount,entry.currency)}</td>
          <td className="p-r p-mono p-pg-mSpend"><span className={entry.spend>0?'p-neg':'p-pg-muted'}>{entry.spend>0?`− ${money(entry.spend)}`:money(0)}</span>{notes&&<><br/><small className="p-sub p-pg-manNote">{notes}</small></>}</td>
          {canManage&&<td className="p-r p-pg-mAct"><span className="p-pg-rowActions"><button type="button" className="p-btn p-ghost p-small" disabled={busy!==null||editing!==null} onClick={()=>setEditing(entry.id)} aria-label="Cambiar"><Pencil className="p-i" aria-hidden="true"/></button><button type="button" className="p-btn p-ghost p-small" disabled={busy!==null||editing!==null} onClick={()=>void remove(entry)} aria-label="Borrar"><Trash2 className="p-i" aria-hidden="true"/></button></span></td>}
        </tr>;})}</tbody>
    </table></div>}
    {message&&<p className="p-pg-sub" role="status" style={{margin:'8px 0 0'}}>{message}</p>}
  </div>;
}

// Nota real de las cuentas en dólares: cuánto sumamos en dólares y a cuántos pesos llegó, con qué dólar.
type ConvertedSource={label:string;raw:number;currency:string;spend:number};
export function AdCurrencyNote({sources,usdRate,missingDays=0,money}:{sources:ConvertedSource[];usdRate:UsdRateKind;missingDays?:number;money:(value:number)=>string}) {
  const shown=sources.filter(source=>source.raw>0&&source.spend>0);
  if(!shown.length&&!missingDays)return null;
  return <div className="p-note p-reveal p-pg-fx">{shown.map(source=><p key={source.label}>Sumamos <b className="p-mono">{inCurrency(source.raw,source.currency)}</b> de {source.label} a <b className="p-mono">{money(source.spend)}</b> con {rateWords[usdRate]} de cada día.</p>)}
    {missingDays>0&&<p>Faltan cotizaciones del dólar de {missingDays} {missingDays===1?'día':'días'}: ese gasto todavía no se resta.</p>}</div>;
}

// Arma las fuentes de la nota a partir del resumen del panel.
type DashboardLike={metrics:{tiktokAdSpend?:number;tiktokCurrency?:string;tiktokAdsComparable?:boolean;tiktokAdSpendStore?:number;googleAdSpend?:number;googleCurrency?:string;googleAdsComparable?:boolean;googleAdSpendStore?:number};adConversion?:{usdRate:UsdRateKind;missingDays:number;accounts:Array<{name:string;currency:string;rawSpend:number;spend:number;converted:boolean}>;manual?:SpreadEntry[]}};
export function convertedSources(dashboard:DashboardLike|null|undefined):ConvertedSource[] {
  const conversion=dashboard?.adConversion,metrics=dashboard?.metrics;
  if(!conversion||!metrics)return [];
  const out:ConvertedSource[]=conversion.accounts.filter(account=>account.converted).map(account=>({label:`«${account.name}» (Meta)`,raw:account.rawSpend,currency:account.currency.toUpperCase(),spend:account.spend}));
  if(metrics.tiktokCurrency&&!metrics.tiktokAdsComparable)out.push({label:'TikTok',raw:metrics.tiktokAdSpend||0,currency:metrics.tiktokCurrency.toUpperCase(),spend:metrics.tiktokAdSpendStore||0});
  if(metrics.googleCurrency&&!metrics.googleAdsComparable)out.push({label:'Google',raw:metrics.googleAdSpend||0,currency:metrics.googleCurrency.toUpperCase(),spend:metrics.googleAdSpendStore||0});
  const manual=(conversion.manual||[]).filter(entry=>entry.converted);
  if(manual.length)out.push({label:'la publicidad cargada a mano',raw:manual.reduce((sum,entry)=>sum+entry.raw,0),currency:manual[0].currency,spend:manual.reduce((sum,entry)=>sum+entry.spend,0)});
  return out;
}
