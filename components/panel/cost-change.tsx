'use client';

import { useEffect, useState, type ReactNode } from 'react';
import RpDate from './rp-date';
import { argentinaDay } from '../../lib/local-date';

// Lo que comparten los formularios de «Envíos, impuestos y gastos»: desde cuándo vale el cambio, cuánto mueve la
// ganancia de los últimos 30 días y los botones para guardar.
export type Money=(value:number)=>string;
export type Since='hoy'|'fecha'|'siempre';
export const todayInArgentina=()=>argentinaDay(new Date().toISOString());

const ERRORS:Record<string,string>={
  forbidden:'No tenés permiso para cambiar estos datos. Pedíselo a quien administra la tienda.',
  duplicate:'Ya hay una comisión cargada para ese medio de pago. Cambiá esa.',
  invalid_dates:'La fecha en que termina tiene que ser posterior a la que empieza.',
  future_date:'La fecha no puede ser posterior a hoy.',
  future_dollars:'Un gasto en dólares tiene que empezar hoy o antes.',
  rate_unavailable:'No pudimos leer la cotización del dólar. Probá de nuevo en unos minutos.',
  amount_required:'Escribí un valor mayor a cero.',
  not_found:'Ese dato ya no existe. Recargá la página.',
};
export async function sendCosts(body:Record<string,unknown>):Promise<{error?:string;difference?:number;orders?:number;percent?:number}> {
  try {
    const response=await fetch('/api/settings/costs',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json().catch(()=>null) as {error?:string;difference?:number;orders?:number;percent?:number}|null;
    if(response.ok&&data)return data;
    return {error:ERRORS[response.status===403?'forbidden':String(data?.error)]||'No pudimos guardarlo. Revisá los valores y probá de nuevo.'};
  }catch{return {error:'No pudimos confirmar el guardado. Revisá tu conexión y probá de nuevo.'};}
}

export function SincePicker({label,value,date,onValue,onDate}:{label:string;value:Since;date:string;onValue:(value:Since)=>void;onDate:(value:string)=>void}) {
  return <div className="p-ec-when"><span>{label}</span>
    <div className="p-seg" role="group" aria-label={label}>{([['hoy','Desde hoy'],['fecha','Desde otro día'],['siempre','Siempre fue así']] as const).map(([key,text])=><button type="button" key={key} className={value===key?'p-on':''} aria-pressed={value===key} onClick={()=>onValue(key)}>{text}</button>)}</div>
    {value==='fecha'&&<span className="p-input"><RpDate value={date} onChange={event=>onDate(event.target.value)} max={todayInArgentina()} aria-label="Desde qué día"/></span>}
    <small>{value==='siempre'?'Cambian también las ventas y los meses anteriores.':'Lo de antes queda como estaba.'}</small></div>;
}
export const sinceDay=(value:Since,date:string)=>value==='siempre'?null:value==='hoy'?todayInArgentina():date;

// Pide la cuenta medio segundo después del último cambio.
function useImpact(body:Record<string,unknown>|null) {
  const key=body?JSON.stringify(body):'';
  const [result,setResult]=useState<{key:string;difference:number|null}>({key:'',difference:null});
  useEffect(()=>{
    if(!key)return;
    let cancelled=false;
    const timer=setTimeout(()=>{void sendCosts({...JSON.parse(key) as Record<string,unknown>,preview:true}).then(data=>{if(!cancelled)setResult({key,difference:data.difference??null});});},500);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[key]);
  return !key?null:result.key===key?result.difference===null?null:{difference:result.difference}:'loading' as const;
}

export default function ChangeForm({body,money,children,onSaved,onCancel,saveLabel='Guardar'}:{body:Record<string,unknown>|null;money:Money;children:ReactNode;onSaved:()=>Promise<unknown>;onCancel:()=>void;saveLabel?:string}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const impact=useImpact(body);
  async function save() {
    if(!body||busy)return;
    setBusy(true);setError('');
    const result=await sendCosts(body);
    if(result.error){setError(result.error);setBusy(false);return;}
    await onSaved();setBusy(false);
  }
  const amount=impact&&impact!=='loading'?impact.difference:0;
  return <form className="p-ec-form" onSubmit={event=>{event.preventDefault();void save();}}>
    <fieldset disabled={busy}>{children}</fieldset>
    {impact&&<p className="p-ec-impact" role="status">{impact==='loading'?'Calculando cuánto cambia tu ganancia…':Math.abs(amount)<1?'Con este cambio, la ganancia de los últimos 30 días sería la misma.':amount<0?<>Con este cambio, en los últimos 30 días hubieras ganado <b className="p-neg">{`${money(-amount)} menos`}</b>.</>:<>Con este cambio, en los últimos 30 días hubieras ganado <b className="p-pos">{`${money(amount)} más`}</b>.</>}</p>}
    {error&&<p className="p-ec-error" role="alert">{error}</p>}
    <div className="p-actions"><button type="button" className="p-btn p-ghost" disabled={busy} onClick={onCancel}>Cancelar</button><button type="submit" className="p-btn p-primary" disabled={!body||busy}>{busy?'Guardando…':saveLabel}</button></div>
  </form>;
}

export function Field({label,value,onChange,suffix,prefix,placeholder,wide}:{label:string;value:string;onChange:(value:string)=>void;suffix?:string;prefix?:ReactNode;placeholder?:string;wide?:boolean}) {
  return <label className={`p-field${wide?' p-ec-wide':''}`}><span className="p-fieldLabel">{label}</span><span className="p-input">{prefix}<input value={value} inputMode={wide?'text':'decimal'} maxLength={80} placeholder={placeholder} aria-label={label} onChange={event=>onChange(event.target.value)}/>{suffix&&<span>{suffix}</span>}</span></label>;
}
