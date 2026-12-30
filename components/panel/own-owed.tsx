'use client';

import { FormEvent, useState } from 'react';
import { ChannelLogo } from './product-parts';
import { costInputEdit, parseCost } from '../../lib/amount-input';
import { DIRECT_PAYMENTS, DIRECT_PAYMENT_LABELS, paymentHasFee, type DirectPayment } from '../../lib/direct-sales';
import { argentinaDay } from '../../lib/local-date';
import { todayInArgentina } from '../../lib/own-channels';
import { salesChannelLabel } from '../../lib/sales-channels';
import { count, dayLabel, onlyAmount, send, type Money, type PendingStock, type SaleRow } from './own-shared';

const FIRST=5;
function Payment({sale,money,onPaid,onCancel}:{sale:SaleRow;money:Money;onPaid:(message:string)=>Promise<unknown>;onCancel:()=>void}) {
  const [amount,setAmount]=useState(costInputEdit(sale.owed)),[method,setMethod]=useState<DirectPayment>('transferencia'),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const value=parseCost(amount),valid=Number.isFinite(value)&&value>0&&value<=sale.owed+.005;
  async function submit(event:FormEvent) {
    event.preventDefault();
    if(!valid){setError(value>sale.owed?`Te debe ${money(sale.owed)}. El pago no puede ser mayor.`:'Escribí cuánto te pagó.');return;}
    setBusy(true);setError('');
    const {data,error:failed}=await send<{settled:boolean;paid:number}>('POST','/api/sales/direct/payment',{id:sale.id,amount:value,payment:method});
    if(!data){setError(failed||'');setBusy(false);return;}
    await onPaid(data.settled?`La venta ${sale.number} quedó cobrada. Ya suma en tu ganancia.`:`Pago anotado. Todavía te debe ${money(sale.total-data.paid)}.`);
  }
  return <form className="p-oc-payForm" onSubmit={submit}><label className="p-field"><span className="p-fieldLabel">¿Cuánto te pagó?</span><span className="p-input"><b className="p-simAffix">$</b><input autoFocus inputMode="decimal" value={amount} onChange={event=>setAmount(onlyAmount(event.target.value))}/></span></label>
    <div className="p-field"><span className="p-fieldLabel">¿Cómo?</span><div className="p-simChips" role="group" aria-label="Medio de pago">{DIRECT_PAYMENTS.map(item=><button type="button" key={item} className={method===item?'p-on':undefined} aria-pressed={method===item} onClick={()=>setMethod(item)}>{DIRECT_PAYMENT_LABELS[item]}</button>)}</div></div>
    <div className="p-actions"><button type="button" className="p-btn p-ghost p-small" onClick={onCancel}>Cancelar</button><button className="p-btn p-primary p-small" disabled={busy}>{busy?'Guardando…':'Guardar el pago'}</button></div>
    {paymentHasFee(method)&&<p className="p-sub">Le restamos la comisión de cobro de ese canal.</p>}{error&&<p className="p-ec-error" role="alert">{error}</p>}</form>;
}

// Ventas que todavía no te pagaron, de la más vieja a la más nueva.
export function OwedSales({owed,money,canManage,onChanged}:{owed:SaleRow[];money:Money;canManage:boolean;onChanged:(message:string)=>Promise<unknown>}) {
  const [open,setOpen]=useState(''),[all,setAll]=useState(false),today=todayInArgentina();
  if(!owed.length)return null;
  const total=owed.reduce((sum,sale)=>sum+sale.owed,0),age=(sale:SaleRow)=>Math.max(0,Math.round((Date.parse(today)-Date.parse(argentinaDay(sale.createdAt)))/864e5));
  return <section className="p-card p-oc-owed" id="te-deben"><header><div><h2>Te deben</h2><p>Estas ventas suman en tu ganancia cuando te las terminan de pagar.</p></div><b className="p-mono">{money(total)}</b></header>
    <ul>{(all?owed:owed.slice(0,FIRST)).map(sale=>{const days=age(sale);return <li key={sale.id}>
      <div className="p-oc-owedRow"><span><b>{sale.customer?<span translate="no">{sale.customer}</span>:'Sin nombre'}</b><small><span>{`Venta ${sale.number}`}</span><span>{dayLabel(argentinaDay(sale.createdAt))}</span>{days>0&&<span className={days>=30?'is-late':undefined}>{days===1?'Hace 1 día':`Hace ${count(days)} días`}</span>}</small></span>
        <span className="p-oc-owedMoney"><b className="p-mono">{money(sale.owed)}</b><small>{sale.paid?`Pagó ${money(sale.paid)} de ${money(sale.total)}`:'Todavía no pagó nada'}</small></span>
        {canManage&&open!==sale.id&&<button type="button" className="p-btn p-small" onClick={()=>setOpen(sale.id)}>Anotar un pago</button>}</div>
      {open===sale.id&&<Payment sale={sale} money={money} onCancel={()=>setOpen('')} onPaid={async message=>{await onChanged(message);setOpen('');}}/>}</li>;})}</ul>
    {!all&&owed.length>FIRST&&<button type="button" className="p-linkBtn" onClick={()=>setAll(true)}>{`Ver las ${count(owed.length)}`}</button>}</section>;
}

// Rentia lee el stock de las tiendas pero no lo cambia: lo vendido por fuera lo baja la persona en su tienda.
export function StockToDiscount({stock,canManage,onChanged}:{stock:PendingStock[];canManage:boolean;onChanged:(message:string)=>Promise<unknown>}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[all,setAll]=useState(false);
  if(!stock.length)return null;
  const providers=[...new Set(stock.map(row=>row.provider))];
  async function done(rows:PendingStock[]) {
    setBusy(true);setError('');
    const {error:failed}=await send('POST','/api/sales/stock',{variantIds:rows.map(row=>row.variantId)});
    if(failed)setError(failed);else await onChanged(rows.length===1?'Listo, ese producto ya está al día.':'Listo, tu stock ya está al día.');
    setBusy(false);
  }
  return <section className="p-card p-oc-stock"><header><div><h2>Falta descontar en tu tienda</h2><p>Rentia no puede cambiar el stock de tu tienda. Entrá, dejá estas cantidades y marcalo acá.</p></div>{canManage&&stock.length>1&&<button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void done(stock)}>Ya desconté todo</button>}</header>
    {providers.map(provider=>{const rows=stock.filter(row=>row.provider===provider);return <div key={provider}><h3><ChannelLogo provider={provider}/>{salesChannelLabel(provider)}</h3><ul>{(all?rows:rows.slice(0,FIRST)).map(row=><li key={row.variantId}>
      <span><b translate="no">{row.name}</b><small>{row.variant&&<span translate="no">{row.variant}</span>}<span>{row.units===1?'Vendiste 1 por fuera':`Vendiste ${count(row.units)} por fuera`}</span></small></span>
      <span className="p-oc-leave"><small>{`Hoy dice ${count(row.store)}`}</small><b>{`Dejalo en ${count(row.leave)}`}</b></span>
      {canManage&&<button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void done([row])}>Ya lo desconté</button>}</li>)}</ul></div>;})}
    {!all&&providers.some(provider=>stock.filter(row=>row.provider===provider).length>FIRST)&&<button type="button" className="p-linkBtn" onClick={()=>setAll(true)}>{`Ver los ${count(stock.length)} productos`}</button>}
    {error&&<p className="p-ec-error" role="alert">{error}</p>}</section>;
}
