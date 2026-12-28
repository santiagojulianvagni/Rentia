'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { importOutflows, type ImportRecord } from '../../lib/imports';
import { plannedOutflows, type PlannedPayment } from '../../lib/planned-payments';
import { parseAmount } from './cash-accounts';
import { confirmDialog } from './rp-confirm';
import RpDate from './rp-date';

// Pagos que Rentia no ve sola: los anota la tienda acá (impuestos, una deuda, un retiro) o salen de un pedido
// de stock de Inventario. Junto con los de importaciones, bajan del calendario en su fecha.
const asDate=(date:string)=>new Date(`${date}T00:00:00Z`);
const shortDate=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'numeric',timeZone:'UTC'});
const weekdayDate=new Intl.DateTimeFormat('es-AR',{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'});
const NAMES=['Impuestos','Deuda de publicidad','Proveedor','Sueldos','Retiro mío'];

async function load<T>(url:string):Promise<T|null> {
  try{const response=await fetch(url,{cache:'no-store'});return response.ok?await response.json() as T:null;}catch{return null;}
}

export function useCashPayments(today:string|null,usdRate:number|null) {
  const [imports,setImports]=useState<ImportRecord[]>([]);
  const [planned,setPlanned]=useState<PlannedPayment[]>([]);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let cancelled=false;
    Promise.all([load<{imports:ImportRecord[]}>('/api/imports'),load<{payments:PlannedPayment[]}>('/api/cashflow/planned')]).then(([bought,noted])=>{
      if(cancelled)return;
      if(bought?.imports)setImports(bought.imports);
      if(noted?.payments)setPlanned(noted.payments);
      setFailed(!bought?.imports||!noted?.payments);
    });
    return ()=>{cancelled=true;};
  },[attempt]);
  const importPayments=useMemo(()=>today?importOutflows(imports,usdRate,today):[],[imports,usdRate,today]);
  const plannedPayments=useMemo(()=>today?plannedOutflows(planned,today):[],[planned,today]);
  const retry=useCallback(()=>setAttempt(value=>value+1),[]);
  return {planned,setPlanned,importPayments,plannedPayments,failed,retry};
}

export default function PlannedPayments({planned,setPlanned,today,lastDay,money,canManage}:{planned:PlannedPayment[];setPlanned:(update:(list:PlannedPayment[])=>PlannedPayment[])=>void;today:string;lastDay:string|null;money:(value:number)=>string;canManage:boolean}) {
  const [open,setOpen]=useState(false);
  const [name,setName]=useState('');
  const [amount,setAmount]=useState('');
  const [date,setDate]=useState('');
  const [busy,setBusy]=useState<number|'new'|null>(null);
  const [message,setMessage]=useState('');
  const close=()=>{setOpen(false);setName('');setAmount('');setDate('');setMessage('');};

  async function submit(event:FormEvent) {
    event.preventDefault();
    if(busy!==null)return;
    const value=parseAmount(amount);
    if(!name.trim()){setMessage('Escribí qué vas a pagar.');return;}
    if(value===null||value<=0){setMessage('Escribí el monto, por ejemplo 250.000.');return;}
    if(!date){setMessage('Elegí la fecha del pago.');return;}
    setBusy('new');setMessage('');
    try{
      const response=await fetch('/api/cashflow/planned',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:name.trim(),amount:value,date,variantId:null,units:null})});
      const body=await response.json().catch(()=>({})) as {payment?:PlannedPayment;error?:string};
      if(!response.ok||!body.payment)throw new Error(body.error);
      const payment=body.payment;setPlanned(list=>[...list,payment]);close();
    }catch(error){setMessage(error instanceof Error&&error.message==='too_many_payments'?'Llegaste al máximo de pagos anotados: quitá los que ya pagaste.':'No pudimos guardar el pago. Intentá de nuevo.');}
    finally{setBusy(null);}
  }

  async function remove(item:PlannedPayment) {
    if(!await confirmDialog({title:`¿Quitar ${item.name}?`,message:'Deja de restar en el calendario. Si ya lo pagaste, acordate de actualizar tu saldo.',confirmLabel:'Quitar',cancelLabel:'Cancelar'}))return;
    setBusy(item.id);setMessage('');
    const response=await fetch('/api/cashflow/planned',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id:item.id})}).catch(()=>null);
    if(response?.ok)setPlanned(list=>list.filter(other=>other.id!==item.id));else setMessage('No pudimos quitar el pago. Intentá de nuevo.');
    setBusy(null);
  }

  const when=(item:PlannedPayment)=>item.date<today?`venció el ${shortDate.format(asDate(item.date))}`:item.date===today?'hoy':`el ${weekdayDate.format(asDate(item.date))}`;
  if(!planned.length&&!canManage)return null;
  return <div className="p-cf-planned">
    <div className="p-cf-plannedHead"><div><b>Pagos anotados</b><span className="p-sub">{planned.length?'Cuando los pagues, quitalos de acá.':'¿Tenés que pagar impuestos, una deuda o vas a retirar plata? Anotalo y el calendario lo resta en su fecha.'}</span></div>
      {canManage&&!open&&<button type="button" className="p-btn p-small" onClick={()=>setOpen(true)}><Plus className="p-i" aria-hidden="true"/> Anotar un pago</button>}</div>
    {open&&<form className="p-cf-payForm" onSubmit={submit}>
      <div className="p-simChips" role="group" aria-label="Qué vas a pagar">{NAMES.map(item=><button type="button" key={item} className={name===item?'p-on':undefined} aria-pressed={name===item} disabled={busy!==null} onClick={()=>{setName(item);setMessage('');}}>{item}</button>)}</div>
      <div className="p-cf-payFields">
        <label>Qué vas a pagar<span className="p-input"><input value={name} maxLength={120} disabled={busy!==null} onChange={event=>{setName(event.target.value);setMessage('');}} placeholder="Ej.: IVA de diciembre" aria-label="Qué vas a pagar"/></span></label>
        <label>Monto<span className="p-input"><span>$</span><input value={amount} disabled={busy!==null} onChange={event=>{setAmount(event.target.value.replace(/[^0-9.,]/g,''));setMessage('');}} inputMode="decimal" placeholder="0" aria-label="Monto del pago"/></span></label>
        <div className="p-cf-payDate"><span>Fecha</span><span className="p-input"><RpDate value={date} min={today} disabled={busy!==null} onChange={event=>{setDate(event.target.value);setMessage('');}} aria-label="Fecha del pago"/></span></div>
      </div>
      <p className="p-sub">Cambia tu plata, no tu ganancia. Lo que pagás todos los meses va mejor en gastos fijos, con su día de pago.</p>
      {message&&<p className="p-cf-payError p-neg" role="alert">{message}</p>}
      <div className="p-cashAccActions"><button type="submit" className="p-btn p-primary p-small" disabled={busy!==null}>{busy==='new'?'Guardando…':'Guardar pago'}</button><button type="button" className="p-btn p-small" disabled={busy!==null} onClick={close}>Cancelar</button></div>
    </form>}
    {message&&!open&&<p className="p-cf-payError p-neg" role="alert">{message}</p>}
    {planned.length>0&&<ul className="p-weekList p-cf-plannedList">{[...planned].sort((a,b)=>a.date.localeCompare(b.date)).map(item=><li key={item.id}><span>{item.name}</span><small className="p-sub">{when(item)}{lastDay&&item.date>lastDay?' · después de lo que muestra la tabla':''}</small><b className="p-mono">{money(item.amount)}</b>{canManage&&<button type="button" className="p-linkBtn" disabled={busy===item.id} onClick={()=>void remove(item)}>Quitar</button>}</li>)}</ul>}
  </div>;
}
