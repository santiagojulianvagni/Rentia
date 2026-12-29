'use client';

import { useEffect, useRef, useState } from 'react';
import { fillRecoveryTemplate, shortName } from '../../lib/abandoned-carts';
import { cleanCartMessages, DEFAULT_CART_MESSAGES, MESSAGE_MAX, type CartMessages } from '../../lib/cart-messages';
import { cartProfit, type CartNumbers } from '../../lib/cart-profit';
import { messageFor, type OpenCart } from './cart-list';

// Antes el mensaje quedaba guardado en cada navegador: si la cuenta todavía no tiene uno, se toma ese.
const OLD_KEY='rentia-cart-template';
export function oldMessages():CartMessages|null {
  try {
    const first=window.localStorage.getItem(OLD_KEY),coupon=window.localStorage.getItem(`${OLD_KEY}-coupon`);
    return first||coupon?cleanCartMessages({first:first?JSON.parse(first):undefined,coupon:coupon?JSON.parse(coupon):undefined}):null;
  } catch { return null; }
}

export default function CartMessage({messages,sample,oldSample,numbers,store,now,canEdit,money,onSave}:{messages:CartMessages;sample:OpenCart|null;oldSample:OpenCart|null;numbers:CartNumbers;store:string;now:number;canEdit:boolean;money:(value:number)=>string;onSave:(messages:CartMessages)=>Promise<boolean>}) {
  const [draft,setDraft]=useState(messages),[kind,setKind]=useState<'first'|'second'>('first'),[state,setState]=useState<'idle'|'saving'|'saved'|'error'>('idle');
  const timer=useRef<number|null>(null);
  useEffect(()=>()=>{if(timer.current)window.clearTimeout(timer.current);},[]);
  // Se guarda solo, un momento después de dejar de escribir.
  const change=(next:CartMessages)=>{
    setDraft(next);setState('saving');
    if(timer.current)window.clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>{void onSave(next).then(ok=>setState(ok?'saved':'error'));},900);
  };
  const {coupon}=draft,cart=(coupon.on&&coupon.code&&oldSample)||sample;
  const preview=cart?messageFor(cart,draft,kind,store,now):fillRecoveryTemplate(draft[kind],{name:'Ana',product:'tu producto',link:'https://tu-tienda.com/carrito',store,coupon:coupon.on&&coupon.code?coupon:null});
  const name=cart?shortName(cart.contact?.name||null)?.split(' ')[0]:'Ana',full=cart&&cartProfit(cart,numbers),after=cart&&cartProfit(cart,numbers,coupon.percent);
  return <div className="p-card p-op-msg p-reveal">
    <div className="p-ct-msgHead"><h3>Tu mensaje</h3><small role="status">{state==='saving'?'Guardando…':state==='saved'?'Guardado':state==='error'?'No se pudo guardar':''}</small></div>
    <div className="p-tabs" role="tablist" aria-label="Qué mensaje"><button type="button" role="tab" aria-selected={kind==='first'} className={kind==='first'?'p-on':undefined} onClick={()=>setKind('first')}>El primero</button><button type="button" role="tab" aria-selected={kind==='second'} className={kind==='second'?'p-on':undefined} onClick={()=>setKind('second')}>Para insistir</button></div>
    <textarea value={draft[kind]} readOnly={!canEdit} onChange={event=>change({...draft,[kind]:event.target.value})} aria-label="Texto del mensaje" maxLength={MESSAGE_MAX} rows={5}/>
    <p className="p-op-small"><span>Se completan solos:</span> <span translate="no">{'{nombre} {producto} {link} {tienda}'}</span>{canEdit&&draft[kind]!==DEFAULT_CART_MESSAGES[kind]&&<> <button type="button" className="p-linkBtn" onClick={()=>change({...draft,[kind]:DEFAULT_CART_MESSAGES[kind]})}>Volver al original</button></>}</p>
    <label className="p-op-switch"><input type="checkbox" checked={coupon.on} disabled={!canEdit} onChange={event=>change({...draft,coupon:{...coupon,on:event.target.checked}})}/><i/><span>Sumar un cupón a los de más de 7 días</span></label>
    {coupon.on&&<div className="p-op-couponRow">
      <label><span>Código</span><input value={coupon.code} readOnly={!canEdit} onChange={event=>change({...draft,coupon:{...coupon,code:event.target.value.slice(0,40)}})} placeholder="VUELVE10"/></label>
      <label><span>Descuento (%)</span><input type="number" inputMode="numeric" min={1} max={90} value={coupon.percent} readOnly={!canEdit} onChange={event=>change({...draft,coupon:{...coupon,percent:Math.max(1,Math.min(90,Math.round(Number(event.target.value))||1))}})}/></label>
      <span className="p-op-small">El cupón tiene que existir en tu tienda: Rentia no lo crea.</span>
      {cart&&typeof full==='number'&&typeof after==='number'&&<p className={`p-ct-couponNote ${after<0?'is-bad':''}`}>{after<0?`Con ese descuento perdés ${money(-after)} en un carrito de ${money(cart.total)}.`:`En un carrito de ${money(cart.total)} te quedan ${money(after)} en vez de ${money(full)}.`}</p>}
    </div>}
    <span className="p-op-small">{name?`Así le llega a ${name}:`:'Así le llega:'}</span>
    <div className="p-op-bubble" translate="no">{preview}</div>
  </div>;
}
