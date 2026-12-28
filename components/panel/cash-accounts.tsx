'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Banknote, CircleDollarSign, Landmark, Pencil, Plus, Trash2, Wallet, type LucideIcon } from 'lucide-react';
import { ACCOUNT_KINDS, ACCOUNT_LABELS, cashTotal, type AccountKind, type CashAccount, type Currency } from '../../lib/imports';
import { confirmDialog } from './rp-confirm';
import RetryNotice from './retry-notice';

// Plata disponible: el saldo de cada cuenta (Mercado Pago, banco, dólares, efectivo), cargado a mano.
// La suma en pesos es el saldo de hoy del calendario del Cashflow. handwritten: el saldo suelto que antes se
// escribía en el calendario; la primera cuenta arranca con ese monto.
const KIND_ICONS:Record<AccountKind,LucideIcon>={mercadopago:Wallet,banco:Landmark,dolares:CircleDollarSign,efectivo:Banknote,otro:Wallet};
const KIND_DEFAULTS:Record<AccountKind,{name:string;currency:Currency}>={mercadopago:{name:'Mercado Pago',currency:'ARS'},banco:{name:'Banco',currency:'ARS'},dolares:{name:'Dólares',currency:'USD'},efectivo:{name:'Efectivo',currency:'ARS'},otro:{name:'',currency:'ARS'}};
const ERRORS:Record<string,string>={account_name_taken:'Ya tenés una cuenta con ese nombre.',too_many_accounts:'Podés tener hasta 20 cuentas.'};
const STALE_DAYS=7;

type Draft={name:string;kind:AccountKind;currency:Currency;balance:string};
const toDraft=(account?:CashAccount):Draft=>account?{name:account.name,kind:account.kind,currency:account.currency,balance:String(account.balance).replace('.',',')}:{name:'Mercado Pago',kind:'mercadopago',currency:'ARS',balance:''};
// Acepta 1.234.567,89 o 1234567.89.
export const parseAmount=(text:string)=>{
  const clean=text.trim().replace(/\s|\$/g,'');if(!clean)return null;
  const normalized=clean.includes(',')?clean.replace(/\./g,'').replace(',','.'):/^-?\d{1,3}(\.\d{3})+$/.test(clean)?clean.replace(/\./g,''):clean;
  const value=Number(normalized);return Number.isFinite(value)?value:null;
};
const usd=(value:number)=>`US$ ${value.toLocaleString('es-AR',{maximumFractionDigits:2})}`;
const daysAgo=(iso:string)=>Math.max(0,Math.floor((Date.now()-Date.parse(iso))/86400000));
const ago=(iso:string)=>{const days=daysAgo(iso);return days===0?'hoy':days===1?'ayer':`hace ${days} días`;};

export default function CashAccounts({money,canManage,usdRate,handwritten=null,onTotal}:{money:(value:number)=>string;canManage:boolean;usdRate:number|null;handwritten?:number|null;onTotal:(total:number|null)=>void}) {
  const [accounts,setAccounts]=useState<CashAccount[]|null>(null);
  const [failed,setFailed]=useState(false);
  const [editing,setEditing]=useState<number|'new'|null>(null);
  const [draft,setDraft]=useState<Draft>(toDraft());
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');

  const load=useCallback(async()=>{
    const response=await fetch('/api/cashflow/accounts',{cache:'no-store'});
    if(!response.ok)throw new Error();
    const data=await response.json() as {accounts:CashAccount[]};
    setAccounts(data.accounts);
    return data.accounts;
  },[]);
  useEffect(()=>{queueMicrotask(()=>{load().catch(()=>setFailed(true));});},[load]);

  const total=accounts?cashTotal(accounts,usdRate):null;
  useEffect(()=>{onTotal(accounts&&accounts.length&&total?total.totalArs:null);},[accounts,total?.totalArs,onTotal]); // eslint-disable-line react-hooks/exhaustive-deps

  const start=(target:number|'new')=>{setEditing(target);setMessage('');setDraft(target==='new'?{...toDraft(),balance:!accounts?.length&&handwritten!==null?String(handwritten).replace('.',','):''}:toDraft(accounts?.find(item=>item.id===target)));};
  const pickKind=(kind:AccountKind)=>setDraft(current=>{const defaults=KIND_DEFAULTS[kind];const autoName=!current.name.trim()||Object.values(KIND_DEFAULTS).some(item=>item.name===current.name);return {...current,kind,currency:defaults.currency,name:autoName?defaults.name:current.name};});

  async function submit(event:FormEvent) {
    event.preventDefault();
    if(!canManage||saving||editing===null)return;
    const balance=parseAmount(draft.balance);
    if(!draft.name.trim()){setMessage('Poné un nombre para la cuenta.');return;}
    if(balance===null){setMessage('Escribí el saldo, por ejemplo 250.000.');return;}
    setSaving(true);setMessage('');
    try {
      const body={name:draft.name.trim(),kind:draft.kind,currency:draft.currency,balance};
      const response=await fetch('/api/cashflow/accounts',{method:editing==='new'?'POST':'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(editing==='new'?body:{...body,id:editing})});
      const data=await response.json().catch(()=>({})) as {error?:string};
      if(!response.ok)throw new Error(data.error);
      await load();setEditing(null);
    } catch(error) {setMessage(ERRORS[error instanceof Error?error.message:'']||'No pudimos guardar la cuenta. Intentá de nuevo.');}
    finally {setSaving(false);}
  }

  async function remove(account:CashAccount) {
    if(!await confirmDialog({title:`¿Borrar ${account.name}?`,message:'Se borra el saldo cargado de esta cuenta.',confirmLabel:'Borrar cuenta',cancelLabel:'Cancelar',danger:true}))return;
    const response=await fetch('/api/cashflow/accounts',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id:account.id})}).catch(()=>null);
    if(!response?.ok){setMessage('No pudimos borrar la cuenta.');return;}
    await load().catch(()=>undefined);setEditing(null);
  }

  const stale=accounts?.some(account=>daysAgo(account.updatedAt)>=STALE_DAYS);
  const form=<form className="p-cashAccForm" onSubmit={submit}>
    <div className="p-simChips" role="group" aria-label="Tipo de cuenta">{ACCOUNT_KINDS.map(kind=>{const Icon=KIND_ICONS[kind];return <button type="button" key={kind} disabled={saving} className={draft.kind===kind?'p-on':undefined} aria-pressed={draft.kind===kind} onClick={()=>pickKind(kind)}><Icon className="p-i" aria-hidden="true"/> {ACCOUNT_LABELS[kind]}</button>;})}</div>
    <div className="p-cashAccFields">
      <label>Nombre<span className="p-input"><input value={draft.name} maxLength={40} disabled={saving} onChange={event=>setDraft({...draft,name:event.target.value})} placeholder="Banco Galicia" aria-label="Nombre de la cuenta"/></span></label>
      <label>Moneda<span className="p-tabs p-cashAccCurrency" role="group" aria-label="Moneda">{(['ARS','USD'] as Currency[]).map(value=><button type="button" key={value} disabled={saving} className={draft.currency===value?'p-on':undefined} aria-pressed={draft.currency===value} onClick={()=>setDraft({...draft,currency:value})}>{value==='ARS'?'Pesos':'Dólares'}</button>)}</span></label>
      <label>Saldo de hoy<span className="p-input"><span>{draft.currency==='USD'?'US$':'$'}</span><input value={draft.balance} disabled={saving} onChange={event=>setDraft({...draft,balance:event.target.value.replace(/[^0-9.,-]/g,'')})} inputMode="decimal" placeholder="0" aria-label="Saldo de hoy"/></span></label>
    </div>
    <div className="p-cashAccActions"><button type="submit" className="p-btn p-primary p-small" disabled={saving}>{saving?'Guardando…':editing==='new'?'Agregar cuenta':'Guardar saldo'}</button><button type="button" className="p-btn p-small" disabled={saving} onClick={()=>{setEditing(null);setMessage('');}}>Cancelar</button>{message&&<span className="p-sub" role="status">{message}</span>}</div>
  </form>;

  return <div className="p-card p-reveal p-cashAccounts" id="plata-disponible">
    <div className="p-cardHead"><div><span className="p-eyebrowS">PLATA DISPONIBLE</span><h3>Cuánta plata tenés hoy</h3><span className="p-sub">El saldo de tus cuentas. Con esto calculamos el saldo de cada semana.</span></div>
      {canManage&&accounts&&accounts.length>0&&editing===null&&accounts.length<20&&<button type="button" className="p-btn p-small" onClick={()=>start('new')}><Plus className="p-i" aria-hidden="true"/> Agregar cuenta</button>}</div>
    {failed&&<RetryNotice title="No pudimos cargar tus cuentas" onRetry={()=>{setFailed(false);load().catch(()=>setFailed(true));}}/>}
    {accounts&&!accounts.length&&editing===null&&<div className="p-cashAccEmpty"><p>Cargá cuánto tenés en Mercado Pago, en el banco o en dólares, y Rentia te muestra el total y cómo te queda cada semana.</p>{canManage?<button type="button" className="p-btn p-primary p-small" onClick={()=>start('new')}><Plus className="p-i" aria-hidden="true"/> Cargar mi primera cuenta</button>:<span className="p-sub">Las carga el propietario o un administrador.</span>}</div>}
    {accounts&&accounts.length>0&&<ul className="p-cashAccList">
      {accounts.map(account=>{const Icon=KIND_ICONS[account.kind]||Wallet;return editing===account.id?<li key={account.id} className="p-cashAccEditing">{form}</li>
        :<li key={account.id}><i aria-hidden="true"><Icon/></i><span><b>{account.name}</b><small>Actualizado {ago(account.updatedAt)}</small></span>
          <span className="p-cashAccAmount"><b className="p-mono">{account.currency==='USD'?usd(account.balance):money(account.balance)}</b>{account.currency==='USD'&&<small>{usdRate?`≈ ${money(account.balance*usdRate)}`:'Sin cotización'}</small>}</span>
          {canManage&&<span className="p-cashAccTools"><button type="button" className="p-iconBtn" aria-label={`Actualizar ${account.name}`} title="Actualizar saldo" onClick={()=>start(account.id)}><Pencil aria-hidden="true"/></button><button type="button" className="p-iconBtn" aria-label={`Borrar ${account.name}`} title="Borrar" onClick={()=>void remove(account)}><Trash2 aria-hidden="true"/></button></span>}</li>;})}
      <li className="p-cashAccTotal"><span><b>Total disponible</b>{total?.missingRate&&<small>Sin las cuentas en dólares: falta la cotización.</small>}</span><b className="p-mono">{money(total?.totalArs||0)}</b></li>
    </ul>}
    {editing==='new'&&<div className="p-cashAccNew">{form}</div>}
    {stale&&editing===null&&<p className="p-sub" style={{margin:'10px 0 0'}}>Hay saldos de hace más de {STALE_DAYS} días: actualizalos para que el calendario sea exacto.</p>}
  </div>;
}
