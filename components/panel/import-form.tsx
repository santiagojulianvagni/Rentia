'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { importTotals, lineCosts, MAX_LINES, MAX_PAYMENTS, PAYMENT_CONCEPTS, PAYMENT_LABELS, splitBy, type Currency, type ImportInput, type ImportLine, type ImportPayment, type PaymentConcept } from '../../lib/imports';
import { parseAmount } from './cash-accounts';
import ImportProductPicker from './import-product-picker';
import { draftPaymentName, lineName, newLine, newPayment, today, usd, usdUnit, type ImportDraft, type ImportProduct, type LineDraft, type Money, type PaymentDraft } from './import-shared';
import RpDate from './rp-date';
import RpSelect from './rp-select';

const whole=(text:string)=>Number(text.replace(/\D/g,''))||0;
const amountOf=(text:string)=>text.trim()?parseAmount(text):null;
// Lo escrito hasta ahora, para mostrar la cuenta mientras se carga.
const readLine=(line:LineDraft):ImportLine=>({variantId:line.variantId,name:line.name.trim(),units:whole(line.units),price:amountOf(line.price),lost:Math.min(line.lost,whole(line.units)),sellPrice:line.variantId===null?amountOf(line.sellPrice):null,perMonth:line.variantId===null?amountOf(line.perMonth):null});
const readPayment=(payment:PaymentDraft):ImportPayment=>({concept:payment.concept,...(payment.label.trim()?{label:payment.label.trim()}:{}),amount:amountOf(payment.amount)||0,currency:payment.currency,date:payment.date||null,paid:payment.paid,paidOn:payment.paid?payment.paidOn||null:null,rate:payment.paid?amountOf(payment.rate):null});
const SUPPLIER=.3;

export default function ImportForm({initial,isNew,products,usdRate,money,saving,message,onSave,onClose,onRemove}:{initial:ImportDraft;isNew:boolean;products:ImportProduct[];usdRate:number|null;money:Money;saving:boolean;message:string;onSave:(input:ImportInput)=>void;onClose:()=>void;onRemove?:()=>void}) {
  const [draft,setDraft]=useState(initial),[error,setError]=useState('');
  const setLine=(index:number,patch:Partial<LineDraft>)=>setDraft(current=>({...current,lines:current.lines.map((line,item)=>item===index?{...line,...patch}:line)}));
  const setPayment=(index:number,patch:Partial<PaymentDraft>)=>setDraft(current=>({...current,payments:current.payments.map((payment,item)=>item===index?{...payment,...patch}:payment)}));
  const preview=useMemo(()=>({lines:draft.lines.map(readLine),payments:draft.payments.filter(payment=>payment.amount.trim()).map(readPayment),split:draft.split,recoversIva:draft.recoversIva}),[draft]);
  const byId=useMemo(()=>new Map(products.map(item=>[item.variantId,item])),[products]);
  const totals=importTotals(preview,usdRate),costs=lineCosts(preview,usdRate),several=draft.lines.length>1;
  const supplier=preview.lines.reduce((sum,line)=>sum+line.units*(line.price||0),0);
  const canFill=supplier>0&&draft.payments.some(payment=>payment.concept==='sena'&&!payment.amount)&&draft.payments.some(payment=>payment.concept==='saldo'&&!payment.amount);
  const hasIva=draft.payments.some(payment=>payment.concept==='iva'&&payment.amount.trim());
  const missingPrice=several&&draft.split==='value'&&splitBy(preview)==='units';

  function fillSupplier() {
    const first=Math.round(supplier*SUPPLIER*100)/100,rest=Math.round((supplier-first)*100)/100,text=(value:number)=>value.toLocaleString('es-AR',{maximumFractionDigits:2});
    setDraft(current=>({...current,payments:current.payments.map(payment=>payment.concept==='sena'&&!payment.amount?{...payment,amount:text(first),currency:'USD'}:payment.concept==='saldo'&&!payment.amount?{...payment,amount:text(rest),currency:'USD'}:payment)}));
  }
  function submit(event:FormEvent) {
    event.preventDefault();
    if(saving)return;
    const stop=(text:string)=>{setError(text);};
    if(!draft.name.trim())return stop('Poné un nombre, por ejemplo "Anteojos de sol · marzo".');
    for(const [index,line] of preview.lines.entries()) {
      if(line.units<1)return stop(several?`Escribí cuántas unidades vienen del producto ${index+1}.`:'Escribí cuántas unidades trae la importación.');
      if(several&&line.variantId===null&&!line.name)return stop(`Elegí o escribí cuál es el producto ${index+1}.`);
      if([draft.lines[index].price,draft.lines[index].sellPrice,draft.lines[index].perMonth].some(text=>text.trim()&&amountOf(text)===null))return stop('Revisá los números de los productos.');
    }
    for(const payment of draft.payments)if(payment.amount.trim()&&amountOf(payment.amount)===null||payment.rate.trim()&&amountOf(payment.rate)===null)return stop(`Revisá el monto de ${draftPaymentName(payment)}.`);
    setError('');
    onSave({name:draft.name.trim(),lines:preview.lines,split:draft.split,planned:draft.planned,arrivalDate:draft.arrivalDate||null,received:draft.received&&!draft.planned,receivedOn:draft.received?draft.receivedOn||null:null,recoversIva:draft.recoversIva,payments:preview.payments});
  }

  return <form className="p-card p-reveal p-im-form" onSubmit={submit}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">{isNew?'NUEVA IMPORTACIÓN':'EDITAR IMPORTACIÓN'}</span><h3>{isNew?'¿Qué estás importando?':'Cambiá lo que haga falta'}</h3></div>
      <button type="button" className="p-iconBtn" aria-label="Cerrar" onClick={onClose}><X aria-hidden="true"/></button></div>
    <div className="p-im-state" role="group" aria-label="¿Ya la encargaste?">
      <button type="button" aria-pressed={!draft.planned} className={draft.planned?undefined:'is-on'} disabled={saving} onClick={()=>setDraft({...draft,planned:false})}><b>Ya la encargué</b><small>Cuenta en tu Cashflow y en tu stock en camino.</small></button>
      <button type="button" aria-pressed={draft.planned} className={draft.planned?'is-on':undefined} disabled={saving} onClick={()=>setDraft({...draft,planned:true,received:false})}><b>La estoy evaluando</b><small>Solo hace la cuenta para ver si te conviene.</small></button>
    </div>
    <div className="p-im-fields">
      <label>Nombre<span className="p-input"><input value={draft.name} maxLength={80} disabled={saving} onChange={event=>setDraft({...draft,name:event.target.value})} placeholder="Anteojos de sol · marzo" aria-label="Nombre de la importación"/></span></label>
      <label>{draft.received?'La esperabas el':'Llega el'}<span className="p-input"><RpDate value={draft.arrivalDate} disabled={saving} onChange={event=>setDraft({...draft,arrivalDate:event.target.value})} aria-label="Fecha de llegada" placeholder="Sin fecha"/></span></label>
      {draft.received&&<label>Llegó el<span className="p-input"><RpDate value={draft.receivedOn} max={today()} disabled={saving} onChange={event=>setDraft({...draft,receivedOn:event.target.value})} aria-label="Qué día llegó" placeholder="Elegir fecha"/></span></label>}
    </div>
    {!draft.planned&&<label className="p-check"><input type="checkbox" checked={draft.received} disabled={saving} onChange={event=>setDraft({...draft,received:event.target.checked,receivedOn:event.target.checked?draft.receivedOn||(draft.arrivalDate&&draft.arrivalDate<=today()?draft.arrivalDate:today()):''})}/><span>Ya llegó la mercadería</span></label>}

    <h4>Qué viene</h4>
    <div className="p-im-lines">{draft.lines.map((line,index)=><div className="p-im-line" key={line.key}>
      <div className="p-im-lineTop">
        <label className="p-im-lineProduct"><small>Producto</small><ImportProductPicker value={line.variantId} name={line.name} products={products} taken={draft.lines.flatMap((other,item)=>item!==index&&other.variantId!==null?[other.variantId]:[])} disabled={saving} onChange={next=>setLine(index,next)}/></label>
        <label><small>Unidades</small><span className="p-input"><input value={line.units} disabled={saving} onChange={event=>setLine(index,{units:event.target.value.replace(/[^0-9.]/g,'')})} inputMode="numeric" placeholder="1.800" aria-label="Unidades"/></span></label>
        <label><small>Cobra el proveedor</small><span className="p-input"><i>US$</i><input value={line.price} disabled={saving} onChange={event=>setLine(index,{price:event.target.value.replace(/[^0-9.,]/g,'')})} inputMode="decimal" placeholder="Por unidad" aria-label="Precio del proveedor por unidad, en dólares"/></span></label>
        {several&&<button type="button" className="p-iconBtn" aria-label="Quitar este producto" disabled={saving} onClick={()=>setDraft(current=>({...current,lines:current.lines.filter((_,item)=>item!==index)}))}><Trash2 aria-hidden="true"/></button>}
      </div>
      {line.variantId===null&&line.name.trim()!==''&&<div className="p-im-new"><span>Es un producto nuevo. Si me decís a cuánto lo venderías, te calculo si conviene.</span>
        <label><small>Lo venderías a</small><span className="p-input"><i>$</i><input value={line.sellPrice} disabled={saving} onChange={event=>setLine(index,{sellPrice:event.target.value.replace(/[^0-9.,]/g,'')})} inputMode="decimal" placeholder="0" aria-label="Precio de venta"/></span></label>
        <label><small>Ventas por mes</small><span className="p-input"><input value={line.perMonth} disabled={saving} onChange={event=>setLine(index,{perMonth:event.target.value.replace(/[^0-9.,]/g,'')})} inputMode="decimal" placeholder="60" aria-label="Cuántas venderías por mes"/></span></label></div>}
    </div>)}
      {draft.lines.length<MAX_LINES&&<button type="button" className="p-btn p-small p-im-add" disabled={saving} onClick={()=>setDraft(current=>({...current,lines:[...current.lines,newLine()]}))}><Plus className="p-i" aria-hidden="true"/> Agregar otro producto</button>}
    </div>
    {several&&<div className="p-im-split"><span>Repartir el flete, los impuestos y el resto según</span><div className="p-tabs" role="group" aria-label="Cómo repartir los gastos">{([['value','Lo que vale cada uno'],['units','Las unidades']] as const).map(([value,label])=><button type="button" key={value} disabled={saving} className={draft.split===value?'p-on':undefined} aria-pressed={draft.split===value} onClick={()=>setDraft({...draft,split:value})}>{label}</button>)}</div>{missingPrice&&<small>Falta lo que cobra el proveedor por alguno: por ahora se reparte por unidades.</small>}</div>}

    <h4>Qué pagás</h4>
    {canFill&&<p className="p-im-fill"><span>{`Lo del proveedor suma ${usd(supplier)}.`}</span> <button type="button" className="p-linkBtn" disabled={saving} onClick={fillSupplier}>Completar 30 % de seña y 70 % de saldo</button></p>}
    <div className="p-im-payments">{draft.payments.map((payment,index)=><div className="p-im-payment" key={index}>
      <span className="p-input p-im-what"><RpSelect value={payment.concept} disabled={saving} onChange={event=>setPayment(index,{concept:event.target.value as PaymentConcept})} aria-label="Concepto">{PAYMENT_CONCEPTS.map(concept=><option key={concept} value={concept}>{PAYMENT_LABELS[concept]}</option>)}</RpSelect></span>
      {payment.concept==='otro'&&<span className="p-input p-im-other"><input value={payment.label} maxLength={40} disabled={saving} onChange={event=>setPayment(index,{label:event.target.value})} placeholder="Qué es" aria-label="Nombre del pago"/></span>}
      <span className="p-input p-im-amount"><button type="button" className="p-im-cur" disabled={saving} aria-label={payment.currency==='USD'?'En dólares. Cambiar a pesos':'En pesos. Cambiar a dólares'} title="Cambiar la moneda" onClick={()=>setPayment(index,{currency:(payment.currency==='USD'?'ARS':'USD') as Currency})}>{payment.currency==='USD'?'US$':'$'}</button><input value={payment.amount} disabled={saving} onChange={event=>setPayment(index,{amount:event.target.value.replace(/[^0-9.,]/g,'')})} inputMode="decimal" placeholder="0" aria-label={`Monto de ${draftPaymentName(payment)}`}/></span>
      <span className="p-input p-im-date">{payment.paid?<RpDate value={payment.paidOn} max={today()} disabled={saving} onChange={event=>setPayment(index,{paidOn:event.target.value,rate:''})} aria-label={`Qué día pagaste ${draftPaymentName(payment)}`} placeholder="Pagado el"/>:<RpDate value={payment.date} disabled={saving} onChange={event=>setPayment(index,{date:event.target.value})} aria-label={`Cuándo vence ${draftPaymentName(payment)}`} placeholder="Vence el"/>}</span>
      <label className="p-im-paid"><input type="checkbox" checked={payment.paid} disabled={saving} onChange={event=>setPayment(index,event.target.checked?{paid:true,paidOn:payment.paidOn||(payment.date&&payment.date<=today()?payment.date:today())}:{paid:false,rate:''})}/>Pagado</label>
      <button type="button" className="p-iconBtn" aria-label={`Quitar ${draftPaymentName(payment)}`} disabled={saving} onClick={()=>setDraft(current=>({...current,payments:current.payments.filter((_,item)=>item!==index)}))}><Trash2 aria-hidden="true"/></button>
      {payment.paid&&payment.currency==='USD'&&<label className="p-im-rate"><span>Dólar de ese día</span><span className="p-input"><i>$</i><input value={payment.rate} disabled={saving} onChange={event=>setPayment(index,{rate:event.target.value.replace(/[^0-9.,]/g,'')})} inputMode="decimal" placeholder="Lo buscamos nosotros" aria-label={`A cuánto estaba el dólar cuando pagaste ${draftPaymentName(payment)}`}/></span></label>}
    </div>)}
      {draft.payments.length<MAX_PAYMENTS&&<button type="button" className="p-btn p-small p-im-add" disabled={saving} onClick={()=>setDraft(current=>({...current,payments:[...current.payments,newPayment('otro','USD')]}))}><Plus className="p-i" aria-hidden="true"/> Agregar otro pago</button>}
    </div>
    {hasIva&&<div className="p-im-iva"><div><b>¿Después descontás el IVA y las percepciones?</b><small>Un responsable inscripto en general sí: entonces no son costo del producto. Un monotributista no. Si tenés dudas, preguntale a tu contador.</small></div><div className="p-tabs" role="group" aria-label="¿Recuperás el IVA?">{([[true,'Sí, los recupero'],[false,'No, son un costo']] as const).map(([value,label])=><button type="button" key={label} disabled={saving} className={draft.recoversIva===value?'p-on':undefined} aria-pressed={draft.recoversIva===value} onClick={()=>setDraft({...draft,recoversIva:value})}>{label}</button>)}</div></div>}

    <div className="p-im-preview">
      <div><small>Vas a poner</small><b className="p-mono">{totals.totalArs?money(totals.totalArs):'—'}</b></div>
      <ul>{preview.lines.map((line,index)=><li key={draft.lines[index].key}><span translate="no">{lineName(line,{name:'',lines:preview.lines},byId)||(several?`Producto ${index+1}`:'Cada unidad, puesta acá')}</span><b className="p-mono">{costs[index].unitArs?money(costs[index].unitArs!):'—'}</b><small>{costs[index].unitUsd?usdUnit(costs[index].unitUsd!):''}</small></li>)}</ul>
      {hasIva&&draft.recoversIva===true&&totals.recoverArs?<p>{`Sin contar ${money(totals.recoverArs)} de IVA y percepciones que recuperás.`}</p>:null}
    </div>
    <div className="p-cashAccActions">
      <button type="submit" className="p-btn p-primary" disabled={saving}>{saving?'Guardando…':isNew?'Guardar importación':'Guardar cambios'}</button>
      <button type="button" className="p-btn p-small" disabled={saving} onClick={onClose}>Cancelar</button>
      {onRemove&&<button type="button" className="p-btn p-small" disabled={saving} onClick={onRemove}><Trash2 className="p-i" aria-hidden="true"/> Borrar</button>}
      {(error||message)&&<span className="p-sub p-im-error" role="alert">{error||message}</span>}
    </div>
  </form>;
}
