'use client';

import { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { parseCost } from '../../lib/amount-input';
import { pesos } from './dollar-shared';

const plain=(value:number)=>value.toLocaleString('es-AR',{maximumFractionDigits:2});
const typed=(value:string)=>value.replace(/[^\d.,]/g,'');

// Pasa un monto de dólares a pesos o al revés, con el dólar de la tienda.
export default function DollarCalculator({rate}:{rate:number|null}) {
  const [entry,setEntry]=useState<{side:'usd'|'ars';text:string}>({side:'usd',text:'100'});
  const amount=parseCost(entry.text),ok=Boolean(rate)&&entry.text.trim()!==''&&Number.isFinite(amount);
  const value=(side:'usd'|'ars')=>entry.side===side?entry.text:ok?plain(side==='ars'?amount*rate!:amount/rate!):'';
  const box=(side:'usd'|'ars',label:string,sign:string)=><label className="p-field"><span className="p-fieldLabel">{label}</span><span className="p-input"><i>{sign}</i><input value={value(side)} inputMode="decimal" disabled={!rate} onChange={event=>setEntry({side,text:typed(event.target.value)})}/></span></label>;
  return <section className="p-card p-du-calc"><header><div><h2>Calculadora</h2><p>{rate?`Con el dólar a ${pesos(rate)}`:'Falta la cotización'}</p></div></header>
    <div>{box('usd','Dólares','US$')}<ArrowLeftRight className="p-i" aria-hidden="true"/>{box('ars','Pesos','$')}</div>
    {entry.text.trim()!==''&&!Number.isFinite(amount)&&<p className="p-du-warn">Revisá el número. Escribilo así: 1.250,50</p>}</section>;
}
