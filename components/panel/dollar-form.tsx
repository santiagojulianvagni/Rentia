'use client';

import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { costInputEdit, parseCost, parsePercent } from '../../lib/amount-input';
import type { DollarLoad } from '../../lib/dollar-use';
import { MARKET_TYPES, adjustedRate, asRateType, rateLabels, type RateType } from '../../lib/exchange-rates';
import { dollars, percentText, pesos, rateHints, wholePesos, type DollarData } from './dollar-shared';

// Elegir otro dólar: los precios de hoy, un ajuste opcional y, antes de guardar, qué cambia.
export default function DollarForm({data,load,onClose,onSaved}:{data:DollarData;load:DollarLoad;onClose:()=>void;onSaved:()=>Promise<void>}) {
  const {settings,live,pending}=data,start=asRateType(settings.rate_type);
  const [type,setType]=useState<RateType>(start),[manual,setManual]=useState(start==='manual'&&settings.base_rate>0?costInputEdit(settings.base_rate):''),[percent,setPercent]=useState(settings.adjustment_percent?String(Math.abs(settings.adjustment_percent)).replace('.',','):''),[less,setLess]=useState(settings.adjustment_percent<0),[more,setMore]=useState(settings.adjustment_percent!==0),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const written=parseCost(manual),base=type==='manual'?(written>0?written:null):live.quotes[type]?.sell??null;
  const size=parsePercent(percent),adjust=more&&Number.isFinite(size)?(less?-size:size):0,badPercent=more&&(!Number.isFinite(size)||size<0||adjust<=-100||adjust>500);
  const next=badPercent?null:adjustedRate(base,adjust),before=live.effectiveRate,same=type===start&&adjust===settings.adjustment_percent&&(type!=='manual'||written===settings.base_rate);
  // Un precio manual muy lejos del oficial suele ser un error al escribirlo.
  const official=live.quotes.official?.sell,odd=type==='manual'&&next&&official?next<official/2||next>official*3:false;
  async function save(event:FormEvent) {
    event.preventDefault();if(!next||busy)return;
    setBusy(true);setError('');
    try {
      const response=await fetch('/api/finance/exchange-rate',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({rateType:type,baseRate:base,adjustmentPercent:adjust})});
      if(!response.ok)throw new Error(String(response.status));
      await onSaved();
    } catch(cause) {setError(cause instanceof Error&&cause.message==='403'?'No tenés permiso para cambiarlo. Pedíselo a quien administra la tienda.':'No pudimos guardarlo. Tus valores siguen acá para que pruebes de nuevo.');setBusy(false);}
  }
  const monthly=(rate:number)=>load.expensesUsd*rate,changes=next&&before?[
    load.products.length>0&&{name:load.products.length===1?'El costo de 1 producto':`El costo de ${load.products.length} productos`,note:`Por ejemplo, ${load.products[0].name}`,from:load.products[0].usd*before,to:load.products[0].usd*next},
    load.expensesUsd>0&&{name:'Tus gastos del mes en dólares',note:dollars(load.expensesUsd),from:monthly(before),to:monthly(next)},
    pending.imports.usd>0&&{name:'Lo que falta pagar de importaciones',note:dollars(pending.imports.usd),from:pending.imports.usd*before,to:pending.imports.usd*next},
    pending.accounts.usd>0&&{name:'Tus dólares en el Cashflow',note:dollars(pending.accounts.usd),from:pending.accounts.usd*before,to:pending.accounts.usd*next},
  ].filter(row=>row!==false):[];
  return <section className="p-card p-du-form"><header><div><h2>¿Qué dólar querés usar?</h2><p>Se actualiza solo durante el día, salvo que lo escribas vos.</p></div><button type="button" className="p-iconBtn" aria-label="Cerrar" disabled={busy} onClick={onClose}><X aria-hidden="true"/></button></header>
    <form onSubmit={save}><fieldset disabled={busy}>
      <div className="p-du-rates" role="radiogroup" aria-label="Tipo de dólar">{([...MARKET_TYPES,'manual'] as RateType[]).map(kind=>{const price=kind==='manual'?null:live.quotes[kind]?.sell??null,off=kind!=='manual'&&price===null&&kind!==start;return <label key={kind} className={`p-opt ${type===kind?'p-on':''} ${off?'is-off':''}`}><input type="radio" name="dollar" value={kind} checked={type===kind} disabled={off} onChange={()=>setType(kind)}/><span className="p-radio" aria-hidden="true"/><span><b>{rateLabels[kind]}</b><small>{rateHints[kind]}</small>{kind!=='manual'&&<strong className="p-mono">{price===null?'Sin precio hoy':pesos(price)}</strong>}</span></label>;})}</div>
      {type==='manual'&&<label className="p-field p-du-manual"><span className="p-fieldLabel">Un dólar vale</span><span className="p-input"><i>$</i><input value={manual} autoFocus inputMode="decimal" placeholder={official?costInputEdit(official):''} onChange={event=>setManual(event.target.value.replace(/[^\d.,]/g,''))}/></span></label>}
      {!more?<button type="button" className="p-linkBtn" onClick={()=>setMore(true)}>Sumarle o restarle un porcentaje</button>:<div className="p-du-adjust"><div className="p-seg" role="group" aria-label="Sumar o restar"><button type="button" className={less?'':'p-on'} aria-pressed={!less} onClick={()=>setLess(false)}>Sumarle</button><button type="button" className={less?'p-on':''} aria-pressed={less} onClick={()=>setLess(true)}>Restarle</button></div><span className="p-input"><input value={percent} inputMode="decimal" aria-label="Porcentaje" placeholder="0" onChange={event=>setPercent(event.target.value.replace(/[^\d.,]/g,''))}/><i>%</i></span><button type="button" className="p-linkBtn" onClick={()=>{setMore(false);setPercent('');}}>Sacarlo</button></div>}
      {odd&&<p className="p-du-warn">Está muy lejos del oficial. Revisá que esté bien escrito.</p>}
      {next&&!same&&<div className="p-du-after"><b>{`El dólar pasa de ${pesos(before)} a ${pesos(next)}`}{before&&Math.abs(next/before-1)>=.0005?<em>{next>before?`Sube ${percentText((next/before-1)*100)}`:`Baja ${percentText((1-next/before)*100)}`}</em>:null}</b>
        {changes.length?<ul>{changes.map(row=><li key={row.name}><span>{row.name}<small>{row.note}</small></span><span className="p-mono"><s>{wholePesos(row.from)}</s> {wholePesos(row.to)}</span></li>)}</ul>:<p>No tenés nada cargado en dólares: solo cambia cómo se ven los números si mirás el panel en dólares.</p>}
        {changes.length>0&&<p>Las ventas y los meses que ya pasaron no cambian.</p>}</div>}
      {type==='manual'&&manual.trim()!==''&&!Number.isFinite(written)&&<p className="p-du-warn">Revisá el número. Escribilo así: 1.650,50</p>}
      {badPercent&&percent.trim()!==''&&<p className="p-du-warn">Revisá el porcentaje.</p>}
      {error&&<p className="p-ec-error" role="alert">{error}</p>}
      <div className="p-actions"><button type="button" className="p-btn" onClick={onClose}>Cancelar</button><button type="submit" className="p-btn p-primary" disabled={!next||same}>{busy?'Guardando…':'Usar este dólar'}</button></div>
    </fieldset></form></section>;
}
