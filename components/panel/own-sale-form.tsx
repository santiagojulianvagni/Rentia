'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useMoneyUnit, useSeesProfit } from '../../app/panel/shared';
import { costInputEdit, parseCost } from '../../lib/amount-input';
import { orderExtras } from '../../lib/cost-engine';
import { DIRECT_PAYMENTS, DIRECT_PAYMENT_LABELS, directPaymentOf, directSaleProfit, discountAmount, kindName, kindProvider, paymentHasFee, saleAmounts, type DirectPayment } from '../../lib/direct-sales';
import { argentinaDay } from '../../lib/local-date';
import { percentsAt, todayInArgentina, type ChannelKind } from '../../lib/own-channels';
import { roundAccount } from '../../lib/rounding';
import { taxPercentAt } from '../../lib/tax-setup';
import { ChannelLogo } from './product-parts';
import RpDate from './rp-date';
import { ChannelIcon, count, dayLabel, onlyAmount as clean, send, type Money, type OwnData, type SaleRow } from './own-shared';
import { salesChannelLabel } from '../../lib/sales-channels';

type Variant={variant_id:number;provider:string;product_name:string;variant_name?:string|null;sku:string|null;price:number;effective_cost:number|null;stock:number|null;rentia_archived:number};
type Line={variantId:number;provider:string;name:string;variant:string|null;sku:string|null;quantity:string;price:string};
// Los canales más comunes se ofrecen aunque todavía no estén creados: se crean al guardar la primera venta.
const COMMON:ChannelKind[]=['whatsapp','instagram','local','mayorista','feria'];
const STORE_ORDER=['tiendanube','shopify','mercadolibre'];
const amount=(value:string)=>{const number=parseCost(value);return Number.isFinite(number)&&number>0?number:0;};
export const channelChoices=(data:OwnData)=>[...data.channels.map(channel=>({provider:channel.provider,name:channel.name,kind:channel.kind,own:true})),...COMMON.filter(kind=>!data.channels.some(channel=>channel.kind===kind)).map(kind=>({provider:kindProvider(kind),name:kindName(kind),kind,own:false}))];

export type SaleDraft={mode:'new'|'edit'|'repeat';sale:SaleRow|null;channel?:string};
export default function OwnSaleForm({draft,data,money,onSaved,onClose}:{draft:SaleDraft;data:OwnData;money:Money;onSaved:(message:string)=>Promise<unknown>;onClose:()=>void}) {
  const {sale,mode}=draft,seesProfit=useSeesProfit(),moneyUnit=useMoneyUnit(),editing=mode==='edit',choices=channelChoices(data);
  const [catalog,setCatalog]=useState<Variant[]|null>(null);
  const [date,setDate]=useState(()=>editing&&sale?argentinaDay(sale.createdAt):todayInArgentina());
  const [channel,setChannel]=useState(sale?.provider||draft.channel||choices[0].provider);
  const [lines,setLines]=useState<Line[]>(()=>(sale?.items||[]).flatMap(item=>item.variantId?[{variantId:item.variantId,provider:item.provider||'',name:item.name,variant:item.variant,sku:item.sku,quantity:String(item.quantity),price:costInputEdit(item.unitPrice)}]:[]));
  const [onlyTotal,setOnlyTotal]=useState(Boolean(sale&&!sale.items.some(item=>item.variantId)));
  const [query,setQuery]=useState(''),[total,setTotal]=useState(sale?costInputEdit(sale.subtotal):''),[goodsCost,setGoodsCost]=useState(sale&&sale.productCost?costInputEdit(sale.productCost):'');
  const [discount,setDiscount]=useState(sale?.discount?costInputEdit(sale.discount):''),[percent,setPercent]=useState(false);
  const [settled,setSettled]=useState(!(editing&&sale?.pending)),[advance,setAdvance]=useState(editing&&sale?.paid?costInputEdit(sale.paid):'');
  const [payment,setPayment]=useState<DirectPayment>(directPaymentOf(sale?.payment)||'transferencia');
  const [commission,setCommission]=useState(editing&&sale?.commission?costInputEdit(sale.commission):''),[shipping,setShipping]=useState(sale?.shipping?costInputEdit(sale.shipping):'');
  const [customer,setCustomer]=useState(sale?.customer||''),[note,setNote]=useState(mode==='edit'&&sale?.note||''),[stockDone,setStockDone]=useState(false);
  const [saving,setSaving]=useState(false),[error,setError]=useState('');

  useEffect(()=>{
    fetch('/api/costs/products',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(result=>setCatalog(Array.isArray(result?.products)?(result.products as Variant[]).filter(row=>!Number(row.rentia_archived)):[])).catch(()=>setCatalog([]));
  },[]);
  // Lo que ese canal ya tiene cargado ese mes, para no contar dos veces la misma venta.
  const month=date.slice(0,7),monthKey=`${channel}|${month}`;
  const [totals,setTotals]=useState<{key:string;days:Array<{date:string;revenue:number}>}>({key:'',days:[]});
  useEffect(()=>{
    let cancelled=false;
    fetch(`/api/sales/days?channel=${channel}&month=${month}`,{cache:'no-store'}).then(response=>response.ok?response.json():null).then(result=>{if(!cancelled&&result)setTotals({key:`${channel}|${month}`,days:result.days});}).catch(()=>undefined);
    return ()=>{cancelled=true;};
  },[channel,month]);
  const dayTotal=totals.key===monthKey?totals.days.find(day=>day.date===date&&day.revenue>0):undefined;

  const matches=useMemo(()=>{
    const words=query.trim().toLocaleLowerCase('es-AR').split(/\s+/).filter(Boolean);
    if(words.join('').length<2)return [];
    return (catalog||[]).filter(row=>{const text=`${row.product_name} ${row.variant_name||''} ${row.sku||''}`.toLocaleLowerCase('es-AR');return words.every(word=>text.includes(word));}).sort((a,b)=>STORE_ORDER.indexOf(a.provider)-STORE_ORDER.indexOf(b.provider)).slice(0,8);
  },[catalog,query]);
  const costs=useMemo(()=>new Map((catalog||[]).map(row=>[row.variant_id,Number(row.effective_cost)||0])),[catalog]);

  const own=data.channels.find(item=>item.provider===channel),percents=own?percentsAt(own,date):{costPercent:0,feePercent:0};
  const items=onlyTotal?[]:lines.map(line=>({variantId:line.variantId,quantity:Math.round(amount(line.quantity)),unitPrice:amount(line.price)}));
  const before=saleAmounts({items,amount:onlyTotal?amount(total):null,discount:0}).subtotal,off=discountAmount(before,amount(discount),percent),{total:charged}=saleAmounts({items,amount:onlyTotal?amount(total):null,discount:off});
  const paid=settled?charged:Math.min(charged,amount(advance)),owes=!settled&&paid<charged;
  const showPayment=settled||paid>0,hasFee=showPayment&&paymentHasFee(payment),feePercent=percents.feePercent||data.costs.feePercent||0,suggestedFee=Math.round(paid*feePercent/100),fee=!hasFee?0:commission.trim()?amount(commission):suggestedFee;
  const guess=onlyTotal&&!goodsCost.trim()&&percents.costPercent>0?Math.round(before*percents.costPercent/100):0;
  const productCost=onlyTotal?amount(goodsCost)||guess:items.reduce((sum,item)=>sum+item.quantity*(costs.get(item.variantId)||0),0),costMissing=onlyTotal?!goodsCost.trim()&&!guess:lines.some(line=>!costs.get(line.variantId));
  const taxPercent=taxPercentAt(data.costs.taxPercent||0,data.costs.taxHistory,`${date}T15:00:00.000Z`),extras=seesProfit?orderExtras({provider:channel,total:charged,source_created_at:`${date}T15:00:00.000Z`},data.costs.rules):0;
  const result=directSaleProfit({total:charged,productCost,shipping:amount(shipping),commission:fee,taxPercent,extras}),shown=roundAccount(charged,[productCost,amount(shipping),fee,result.taxes,extras],result.profit,moneyUnit());
  const parts=([['Productos',shown.costs[0]],['Envío',shown.costs[1]],['Comisión',shown.costs[2]],['Impuestos',shown.costs[3]],['Costos por venta',shown.costs[4]]] as const).filter(([,value],index)=>value>0||index===0);

  function add(row:Variant) {
    setLines(current=>current.some(line=>line.variantId===row.variant_id)?current.map(line=>line.variantId===row.variant_id?{...line,quantity:String(amount(line.quantity)+1)}:line):[...current,{variantId:row.variant_id,provider:row.provider,name:row.product_name,variant:row.variant_name||null,sku:row.sku,quantity:'1',price:costInputEdit(Number(row.price)||0)}]);
    setQuery('');setError('');
  }
  const change=(id:number,patch:Partial<Line>)=>setLines(current=>current.map(line=>line.variantId===id?{...line,...patch}:line));

  async function submit(event:FormEvent) {
    event.preventDefault();
    if(saving)return;
    if(!(charged>0)){setError(onlyTotal?'Escribí el monto de la venta.':lines.length?'Revisá las cantidades y los precios.':'Agregá al menos un producto.');return;}
    if(items.some(item=>!item.quantity)){setError('Hay un producto sin cantidad.');return;}
    if([total,goodsCost,discount,advance,commission,shipping,...lines.map(line=>line.price)].some(value=>!Number.isFinite(parseCost(value)))){setError('Hay un importe que no se entiende. Escribilo así: 12.500,50');return;}
    setSaving(true);setError('');
    const {data:saved,error:failed}=await send<{sale:{orderNumber:string;pending:boolean}}>(editing?'PATCH':'POST','/api/sales/direct',{...(editing?{id:sale!.id}:{}),date,channel,payment,items,amount:onlyTotal?amount(total):null,discount:off,paid:settled?null:paid,customer:customer.trim()||null,note:note.trim()||null,stockDone,
      ...(seesProfit?{commission:hasFee?commission.trim()?amount(commission):null:0,shipping:amount(shipping),productCost:onlyTotal&&goodsCost.trim()?amount(goodsCost):null}:{})});
    if(!saved){setError(failed||'');setSaving(false);return;}
    await onSaved(editing?`Venta ${saved.sale.orderNumber} corregida.`:saved.sale.pending?`Venta ${saved.sale.orderNumber} guardada. Va a sumar en tu ganancia cuando te la paguen.`:`Venta ${saved.sale.orderNumber} guardada. Ya está sumada.`);
  }

  const field=(label:string,value:string,set:(value:string)=>void,options:{placeholder?:string;hint?:string}={})=><label className="p-field"><span className="p-fieldLabel">{label}</span><span className="p-input"><b className="p-simAffix">$</b><input inputMode="decimal" value={value} placeholder={options.placeholder} onChange={event=>set(clean(event.target.value))}/></span>{options.hint&&<small className="p-sub">{options.hint}</small>}</label>;
  const manyStores=new Set((catalog||[]).map(row=>row.provider)).size>1,stores=[...new Set(lines.map(line=>line.provider))].map(salesChannelLabel);
  return <form className="p-card p-oc-sale" onSubmit={submit}><fieldset disabled={saving}>
    <header><div><h2>{editing?`Corregir la venta ${sale!.number}`:mode==='repeat'?'Repetir una venta':'Cargar una venta'}</h2>{!editing&&seesProfit&&<p>Entra en tu resumen con su ganancia real.</p>}</div><button type="button" className="p-iconBtn" aria-label="Cerrar" onClick={onClose}><X aria-hidden="true"/></button></header>
    <div className="p-oc-first">
      <div className="p-field"><span className="p-fieldLabel">¿Por dónde vendiste?</span><div className="p-simChips" role="group" aria-label="Canal de la venta">{choices.map(item=><button type="button" key={item.provider} className={channel===item.provider?'p-on':undefined} aria-pressed={channel===item.provider} onClick={()=>setChannel(item.provider)}><ChannelIcon kind={item.kind}/><span translate={item.own?'no':undefined}>{item.name}</span></button>)}</div></div>
      <div className="p-field p-oc-date"><span className="p-fieldLabel">Fecha</span><span className="p-input"><RpDate value={date} max={todayInArgentina()} onChange={event=>setDate(event.target.value)} aria-label="Fecha de la venta"/></span></div>
    </div>
    {dayTotal&&<p className="p-oc-warn" role="status"><b>{`El ${dayLabel(date)} ya tiene cargado un total de ${money(dayTotal.revenue)} en este canal.`}</b> <span>Si esta venta ya está incluida en ese total, no la cargues: se contaría dos veces.</span></p>}

    <div className="p-oc-box">
      <div className="p-oc-boxHead"><span className="p-fieldLabel">{onlyTotal?'Monto de la venta':'¿Qué vendiste?'}</span><button type="button" className="p-linkBtn" onClick={()=>{setOnlyTotal(!onlyTotal);setError('');}}>{onlyTotal?'Elegir los productos':'Poner solo el monto'}</button></div>
      {onlyTotal?<div className="p-oc-two">{field('Total',total,setTotal)}{seesProfit&&field('Costo de la mercadería',goodsCost,setGoodsCost,{placeholder:guess?costInputEdit(guess):undefined,hint:guess?`Si lo dejás vacío, usamos el ${percents.costPercent.toLocaleString('es-AR')} % de este canal.`:'Opcional. Sin este dato no podemos calcular la ganancia.'})}</div>:<>
        <div className="p-simPick"><span className="p-input"><input value={query} onChange={event=>setQuery(event.target.value)} placeholder={catalog?'Buscá por nombre, variante o SKU':'Cargando tu catálogo…'} aria-label="Buscar producto"/></span>
          {matches.length>0&&<ul className="p-simMatches p-oc-matches">{matches.map(row=><li key={row.variant_id}><button type="button" onClick={()=>add(row)}><ChannelLogo provider={row.provider}/><span><b translate="no">{row.product_name}</b><small>{row.variant_name&&<span translate="no">{row.variant_name}</span>}{row.sku&&<span translate="no">{row.sku}</span>}{row.stock!==null&&<span>{`Quedan ${count(Number(row.stock))}`}</span>}</small></span><b className="p-mono">{money(Number(row.price)||0)}</b></button></li>)}</ul>}
          {catalog&&query.trim().length>=2&&!matches.length&&<small className="p-sub">No encontramos productos con esa búsqueda.</small>}</div>
        {lines.length>0&&<ul className="p-oc-lines">{lines.map(line=><li key={line.variantId}>
          <div className="p-oc-name">{manyStores&&<ChannelLogo provider={line.provider}/>}<span><b translate="no">{line.name}</b><small>{line.variant&&<span translate="no">{line.variant}</span>}{seesProfit&&catalog&&<span>{costs.get(line.variantId)?`Te cuesta ${money(costs.get(line.variantId)!)}`:'Sin costo cargado'}</span>}</small></span></div>
          <label><span className="p-sub">Cantidad</span><span className="p-input"><input inputMode="numeric" value={line.quantity} onChange={event=>change(line.variantId,{quantity:event.target.value.replace(/\D/g,'').slice(0,6)})} aria-label={`Cantidad de ${line.name}`}/></span></label>
          <label><span className="p-sub">Precio</span><span className="p-input"><b className="p-simAffix">$</b><input inputMode="decimal" value={line.price} onChange={event=>change(line.variantId,{price:clean(event.target.value)})} aria-label={`Precio de ${line.name}`}/></span></label>
          <b className="p-mono">{money(amount(line.quantity)*amount(line.price))}</b>
          <button type="button" className="p-iconBtn" aria-label={`Sacar ${line.name}`} onClick={()=>setLines(current=>current.filter(item=>item.variantId!==line.variantId))}><X aria-hidden="true"/></button></li>)}</ul>}
      </>}
      {before>0&&<div className="p-oc-discount"><label className="p-field"><span className="p-fieldLabel">Descuento</span><span className="p-input"><button type="button" className="p-ec-coin" aria-label={percent?'Escribir el descuento en pesos':'Escribir el descuento en porcentaje'} onClick={()=>setPercent(!percent)}>{percent?'%':'$'}</button><input inputMode="decimal" value={discount} placeholder="0" aria-label="Descuento" onChange={event=>setDiscount(clean(event.target.value))}/></span></label>{off>0&&<span className="p-sub">{`Queda en ${money(charged)}`}</span>}</div>}
    </div>

    <div className="p-oc-pay">
      <div className="p-field"><span className="p-fieldLabel">¿Ya te pagó?</span><div className="p-seg" role="group" aria-label="¿Ya te pagó?">{([[true,'Sí, todo'],[false,'Todavía no']] as const).map(([value,label])=><button type="button" key={label} className={settled===value?'p-on':''} aria-pressed={settled===value} onClick={()=>setSettled(value)}>{label}</button>)}</div></div>
      {!settled&&field('Seña o parte que ya pagó',advance,setAdvance,{placeholder:'0'})}
      {showPayment&&<div className="p-field"><span className="p-fieldLabel">{settled?'¿Cómo te pagó?':'¿Cómo pagó esa parte?'}</span><div className="p-simChips" role="group" aria-label="Medio de pago">{DIRECT_PAYMENTS.map(item=><button type="button" key={item} className={payment===item?'p-on':undefined} aria-pressed={payment===item} onClick={()=>setPayment(item)}>{DIRECT_PAYMENT_LABELS[item]}</button>)}</div></div>}
    </div>
    <div className="p-oc-more">
      <label className="p-field"><span className="p-fieldLabel">{owes?'¿Quién te debe?':'Cliente (opcional)'}</span><span className="p-input"><input value={customer} maxLength={80} list="p-oc-customers" onChange={event=>setCustomer(event.target.value)} placeholder="Ej.: Laura" autoComplete="off"/></span><datalist id="p-oc-customers">{data.customers.map(name=><option key={name} value={name}/>)}</datalist></label>
      {seesProfit&&hasFee&&field('Comisión que te cobraron',commission,setCommission,{placeholder:costInputEdit(suggestedFee),hint:feePercent?`Si no la sabés, usamos ${feePercent.toLocaleString('es-AR')} %.`:undefined})}
      {seesProfit&&field('Envío que pagaste vos',shipping,setShipping,{placeholder:'0',hint:'Vacío si lo pagó el cliente o lo retiró.'})}
      <label className="p-field"><span className="p-fieldLabel">Nota (opcional)</span><span className="p-input"><input value={note} maxLength={120} onChange={event=>setNote(event.target.value)}/></span></label>
    </div>
    {!onlyTotal&&!editing&&lines.length>0&&<label className="p-check p-oc-check"><input type="checkbox" checked={stockDone} onChange={event=>setStockDone(event.target.checked)}/><span>{`Ya lo desconté del stock en ${stores.join(' y ')}`}</span></label>}

    {charged>0&&<div className="p-oc-result" aria-live="polite"><span><small>{owes?'Te va a entrar':'Te entra'}</small><b className="p-mono">{money(charged)}</b></span>
      {seesProfit&&parts.map(([label,value])=><span key={label}><small>{label}</small><b className="p-mono">{`− ${money(value)}`}</b></span>)}
      {seesProfit?<span className="is-profit"><small>{owes?'Te queda cuando te pague':'Te queda'}</small>{costMissing?<b className="is-missing">Falta el costo</b>:<b className={`p-mono ${result.profit>=0?'p-pos':'p-neg'}`}>{money(shown.result)}</b>}</span>:null}</div>}
    {error&&<p className="p-ec-error" role="alert">{error}</p>}
    <div className="p-actions"><button type="button" className="p-btn p-ghost" onClick={onClose}>Cancelar</button><button type="submit" className="p-btn p-primary">{saving?'Guardando…':editing?'Guardar cambios':'Guardar venta'}</button></div>
  </fieldset></form>;
}
