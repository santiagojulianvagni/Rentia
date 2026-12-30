'use client';

import { FormEvent, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useSeesProfit } from '../../app/panel/shared';
import type { ChannelBook } from '../../db/own-channels';
import { costInputDisplay, costInputEdit, parseCost, parsePercent } from '../../lib/amount-input';
import { percentsAt, todayInArgentina } from '../../lib/own-channels';
import CardTable from './card-table';
import { SincePicker, sinceDay, type Since } from './cost-change';
import OwnSheet from './own-sheet';
import RetryNotice from './retry-notice';
import { confirmDialog } from './rp-confirm';
import { count, dayLabel, onlyAmount, send, type Money } from './own-shared';

type Day={date:string;orders:number;revenue:number;productCost:number|null};
type Edit={orders?:string;revenue?:string;cost?:string};
const monthName=(month:string)=>dayLabel(`${month}-01`,{month:'long',year:'numeric'}),moveMonth=(month:string,by:number)=>{const [year,number]=month.split('-').map(Number);return new Date(Date.UTC(year,number-1+by,1)).toISOString().slice(0,7);};
const FIRST=7;

// El total de cada día de un canal, de hoy para atrás.
function DayTotals({channel,money,canManage,onChanged,onDirty}:{channel:ChannelBook;money:Money;canManage:boolean;onChanged:()=>Promise<unknown>;onDirty:(dirty:boolean)=>void}) {
  const today=todayInArgentina(),seesProfit=useSeesProfit(),[month,setMonth]=useState(today.slice(0,7)),[retry,setRetry]=useState(0),[all,setAll]=useState(false);
  const [data,setData]=useState<{month:string;days:Day[];singles:Array<{date:string;sales:number;total:number}>}|null>(null),[failed,setFailed]=useState(false);
  const [edits,setEdits]=useState<Record<string,Edit>>({}),[focus,setFocus]=useState(''),[saving,setSaving]=useState(false),[message,setMessage]=useState<{error:boolean;text:string}|null>(null);
  const dirty=Object.keys(edits).length>0;
  useEffect(()=>{onDirty(dirty);return ()=>onDirty(false);},[dirty,onDirty]);
  useEffect(()=>{
    let cancelled=false;
    fetch(`/api/sales/days?channel=${channel.provider}&month=${month}`,{cache:'no-store'}).then(async response=>{if(!response.ok)throw new Error();const result=await response.json();if(!cancelled){setData(result);setFailed(false);}}).catch(()=>{if(!cancelled)setFailed(true);});
    return ()=>{cancelled=true;};
  },[channel.provider,month,retry]);
  async function go(by:number) {
    if(dirty&&!await confirmDialog({title:'Tenés cambios sin guardar en este mes',message:'Si cambiás de mes, se pierden.',confirmLabel:'Descartar y cambiar',cancelLabel:'Seguir editando',danger:true}))return;
    setEdits({});setMessage(null);setAll(false);setMonth(moveMonth(month,by));
  }
  const ready=data?.month===month,last=month===today.slice(0,7)?Number(today.slice(8)):new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
  const rows=Array.from({length:last},(_,index)=>`${month}-${String(last-index).padStart(2,'0')}`),saved=(date:string)=>data?.days.find(day=>day.date===date);
  const value=(date:string)=>{const edit=edits[date]||{},old=saved(date);return {orders:edit.orders===undefined?old?.orders||0:Number(edit.orders||0),revenue:edit.revenue===undefined?old?.revenue||0:parseCost(edit.revenue),cost:edit.cost===undefined?old?.productCost??null:edit.cost.trim()?parseCost(edit.cost):null};};
  const totals=ready?rows.reduce((sum,date)=>{const day=value(date);return {orders:sum.orders+day.orders,revenue:sum.revenue+(Number.isFinite(day.revenue)?day.revenue:0)};},{orders:0,revenue:0}):null;
  const set=(date:string,patch:Edit)=>{setMessage(null);setEdits(current=>({...current,[date]:{...current[date],...patch}}));};
  async function save() {
    const changed=Object.keys(edits).map(date=>({date,...value(date)}));
    if(changed.some(day=>!Number.isFinite(day.revenue)||day.revenue<0||day.cost!==null&&(!Number.isFinite(day.cost)||day.cost<0))){setMessage({error:true,text:'Hay un importe que no se entiende. Escribilo así: 12.500,50'});return;}
    setSaving(true);
    const {error}=await send('PUT','/api/sales/days',{channel:channel.provider,days:changed.map(day=>({date:day.date,orders:day.orders,revenue:day.revenue,...(edits[day.date].cost!==undefined?{productCost:day.cost}:{})}))});
    if(error)setMessage({error:true,text:error});
    else {setRetry(current=>current+1);setEdits({});setMessage({error:false,text:'Guardado. Ya está sumado.'});await onChanged();}
    setSaving(false);
  }
  const shown=all?rows:rows.filter((date,index)=>index<FIRST||edits[date]);
  const input=(date:string,key:'orders'|'revenue'|'cost',label:string,placeholder:string)=>{const edit=edits[date]?.[key],day=saved(date),current=key==='orders'?day?.orders||0:key==='revenue'?day?.revenue||0:day?.productCost??0,id=`${date}:${key}`,whole=key==='orders';
    return <input className={`p-cellInput${edit!==undefined?' p-dirty':''}`} inputMode={whole?'numeric':'decimal'} disabled={!canManage||saving} placeholder={placeholder} aria-label={`${label} del ${dayLabel(date)}`} value={edit??(current?whole?String(current):focus===id?costInputEdit(current):costInputDisplay(current):'')} onFocus={()=>setFocus(id)} onBlur={()=>setFocus('')} onChange={event=>set(date,{[key]:whole?event.target.value.replace(/\D/g,'').slice(0,7):onlyAmount(event.target.value)})}/>;};
  return <div className="p-oc-days">
    <div className="p-oc-month"><button type="button" className="p-iconBtn" aria-label="Mes anterior" onClick={()=>void go(-1)}><ChevronLeft aria-hidden="true"/></button><b>{monthName(month)}</b><button type="button" className="p-iconBtn" aria-label="Mes siguiente" disabled={month>=today.slice(0,7)} onClick={()=>void go(1)}><ChevronRight aria-hidden="true"/></button>
      {totals&&<span className="p-sub">{totals.revenue?`${money(totals.revenue)} en ${totals.orders===1?'1 venta':`${count(totals.orders)} ventas`}`:'Sin totales cargados este mes'}</span>}</div>
    {failed?<RetryNotice title="No pudimos cargar este mes" onRetry={()=>setRetry(current=>current+1)}/>:!ready?<div className="p-empty">Cargando el mes…</div>:<>
      <CardTable><table><thead><tr><th>Día</th><th className="p-r">Ventas</th><th className="p-r">Total vendido</th>{seesProfit&&<th className="p-r" data-label="Costo">Costo de la mercadería</th>}</tr></thead><tbody>{shown.map(date=>{const single=data.singles.find(item=>item.date===date),day=value(date),percent=percentsAt(channel,date).costPercent;return <tr key={date}>
        <td><b>{dayLabel(date,{weekday:'short',day:'numeric',month:'short'})}</b>{single&&<small className={day.revenue>0?'p-oc-twice':'p-sub'}>{single.sales===1?`Más 1 venta suelta de ${money(single.total)}`:`Más ${count(single.sales)} ventas sueltas por ${money(single.total)}`}</small>}</td>
        <td className="p-r">{input(date,'orders','Ventas','0')}</td><td className="p-r">{input(date,'revenue','Total vendido','$ 0')}</td>
        {seesProfit&&<td className="p-r">{input(date,'cost','Costo de la mercadería',percent&&day.revenue>0?costInputDisplay(Math.round(day.revenue*percent/100)):percent?`${percent.toLocaleString('es-AR')} %`:'Sin dato')}</td>}</tr>;})}</tbody></table></CardTable>
      {!all&&rows.length>shown.length&&<button type="button" className="p-linkBtn" onClick={()=>setAll(true)}>{`Ver los ${rows.length} días`}</button>}
      {(dirty||message)&&<div className="p-oc-save"><span role="status" className={message?.error?'p-ec-error':message?'p-ec-saved':undefined}>{message?.text||'Tenés cambios sin guardar.'}</span>{dirty&&<button type="button" className="p-btn p-primary" disabled={saving} onClick={()=>void save()}>{saving?'Guardando…':'Guardar'}</button>}</div>}</>}
  </div>;
}

// Nombre y porcentajes del canal, con desde cuándo valen.
export function ChannelSettings({channel,taxPercent,onSaved,onDelete}:{channel:ChannelBook;taxPercent:number|null;onSaved:(message:string)=>Promise<unknown>;onDelete:()=>void}) {
  const edit=(value:number)=>value?String(value).replace('.',','):'';
  const [name,setName]=useState(channel.name),[cost,setCost]=useState(edit(channel.costPercent)),[fee,setFee]=useState(edit(channel.feePercent)),[ownTax,setOwnTax]=useState(channel.taxPercent!==null);
  const [since,setSince]=useState<Since>('hoy'),[date,setDate]=useState(todayInArgentina),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const costPercent=parsePercent(cost),feePercent=parsePercent(fee),moved=costPercent!==channel.costPercent||feePercent!==channel.feePercent,used=channel.days>0;
  async function submit(event:FormEvent) {
    event.preventDefault();
    if(!name.trim()){setError('Ponele un nombre al canal.');return;}
    if(![costPercent,feePercent].every(value=>value>=0&&value<=100)){setError('Los porcentajes van de 0 a 100.');return;}
    setBusy(true);setError('');
    const {error:failed}=await send('PATCH','/api/sales/channels',{id:channel.id,name:name.trim(),costPercent,feePercent,from:moved&&used?sinceDay(since,date):null,ownTax});
    if(failed)setError(failed);else await onSaved('Canal guardado.');
    setBusy(false);
  }
  const field=(label:string,value:string,set:(value:string)=>void,hint:string)=><label className="p-field"><span className="p-fieldLabel">{label}</span><span className="p-input"><input inputMode="decimal" value={value} placeholder="0" onChange={event=>set(onlyAmount(event.target.value))}/><span>%</span></span><small className="p-sub">{hint}</small></label>;
  return <form className="p-ec-form" onSubmit={submit}><fieldset disabled={busy}>
    <div className="p-oc-more"><label className="p-field"><span className="p-fieldLabel">Nombre</span><span className="p-input"><input value={name} maxLength={60} onChange={event=>setName(event.target.value)}/></span></label>
      {field('Costo de la mercadería',cost,setCost,'De cada $ 100 que vendés, cuánto te costó. Lo usamos en los totales por día.')}{field('Comisión de cobro',fee,setFee,'Lo que te cobran la tarjeta, el posnet o el QR.')}</div>
    {moved&&used&&<SincePicker label="¿Desde cuándo?" value={since} date={date} onValue={setSince} onDate={setDate}/>}
    {channel.taxPercent===null?<p className="p-sub">{taxPercent?`Impuestos: se restan los de toda tu tienda (${taxPercent.toLocaleString('es-AR')} %).`:'Impuestos: todavía no cargaste los de tu tienda. Se cargan en «Envíos, impuestos y gastos».'}</p>
      :<label className="p-check p-oc-check"><input type="checkbox" checked={!ownTax} onChange={event=>setOwnTax(!event.target.checked)}/><span>{channel.taxPercent?`Usar los impuestos de toda tu tienda. Hoy sus totales por día restan un ${channel.taxPercent.toLocaleString('es-AR')} % propio.`:'Usar los impuestos de toda tu tienda. Hoy sus totales por día no restan impuestos.'}</span></label>}
    </fieldset>{error&&<p className="p-ec-error" role="alert">{error}</p>}
    <div className="p-actions"><button type="button" className="p-linkBtn p-oc-remove" onClick={onDelete}>Borrar este canal</button><button type="submit" className="p-btn p-primary" disabled={busy}>{busy?'Guardando…':'Guardar'}</button></div>
  </form>;
}

type Tab='dias'|'planilla'|'ajustes';
export default function ChannelDetail({channel,start,money,canManage,taxPercent,onChanged,onDelete,onDirty}:{channel:ChannelBook;start:Tab;money:Money;canManage:boolean;taxPercent:number|null;onChanged:(message?:string)=>Promise<unknown>;onDelete:()=>void;onDirty:(dirty:boolean)=>void}) {
  const seesProfit=useSeesProfit(),[tab,setTab]=useState<Tab>(start),[dirty,setDirty]=useState(false);
  const tabs:Array<[Tab,string]>=[['dias','Total de cada día'],...(canManage?[['planilla','Subir una planilla']] as Array<[Tab,string]>:[]),...(canManage&&seesProfit?[['ajustes','Costos del canal']] as Array<[Tab,string]>:[])];
  async function pick(next:Tab) {
    if(dirty&&next!==tab&&!await confirmDialog({title:'Tenés cambios sin guardar',message:'Si salís de acá, se pierden.',confirmLabel:'Descartar',cancelLabel:'Seguir editando',danger:true}))return;
    setTab(next);
  }
  const [track]=useState(()=>(value:boolean)=>{setDirty(value);onDirty(value);});
  return <div className="p-oc-detail">
    {tabs.length>1&&<div className="p-seg" role="group" aria-label="Qué querés hacer en este canal">{tabs.map(([key,label])=><button type="button" key={key} className={tab===key?'p-on':''} aria-pressed={tab===key} onClick={()=>void pick(key)}>{label}</button>)}</div>}
    {channel.repeated.length>0&&tab==='dias'&&<p className="p-oc-warn"><b>{channel.repeated.length===1?`El ${dayLabel(channel.repeated[0].date)} tiene un total y también ventas sueltas.`:`${count(channel.repeated.length)} días tienen un total y también ventas sueltas.`}</b> <span>Se suman las dos cosas. Si las ventas sueltas ya estaban en el total, borralas.</span></p>}
    {tab==='dias'?<DayTotals channel={channel} money={money} canManage={canManage} onChanged={()=>onChanged()} onDirty={track}/>:tab==='planilla'?<OwnSheet channel={channel} money={money} onChanged={onChanged}/>:<ChannelSettings channel={channel} taxPercent={taxPercent} onSaved={onChanged} onDelete={onDelete}/>}
  </div>;
}
