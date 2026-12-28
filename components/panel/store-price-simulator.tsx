'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import { Search } from 'lucide-react';
import { payOptions, simulateLaunch, type SimulationResult } from '../../lib/launch-simulator';
import { priceInputText } from '../../lib/plain-labels';
import { roundAccount } from '../../lib/rounding';
import { useMoneyUnit } from '../../app/panel/shared';
import { AmountField, parseAmount, PayField, pct, plain, ratesOf, SalesMatchNote, taxStateOf, type CatalogRow, type SimulatorData } from './simulator-shared';
import { pctShort, TaxConfirmedLine, TaxToggle, TaxWarn, useTaxExample } from './tax-notice';

// Cambiar un precio en la tienda online (Tiendanube, Shopify…): cuánto queda por venta con el precio de hoy y con
// otro, con las comisiones, el envío y los impuestos reales del canal, y cuántas ventas hacen falta para ganar lo mismo.
export default function StorePriceSimulator({data,provider,label,money}:{data:SimulatorData;provider:string;label:string;money:(value:number)=>string}) {
  const unit=useMoneyUnit()();
  const catalog=useMemo(()=>data.catalog.filter(row=>row.provider===provider).sort((a,b)=>b.units_sold-a.units_sold),[data.catalog,provider]);
  const [query,setQuery]=useState('');
  const [item,setItem]=useState<CatalogRow|null>(null);
  const [price,setPrice]=useState('');
  const [cost,setCost]=useState('');
  const [pay,setPay]=useState('average');
  const [freeShipping,setFreeShipping]=useState(true);
  const [addTax,setAddTax]=useState(true);
  const [example]=useTaxExample();
  const words=plain(query).split(/\s+/).filter(Boolean),matches=catalog.filter(row=>words.every(word=>plain(`${row.product_name} ${row.sku||''}`).includes(word))).slice(0,8);
  const choose=(row:CatalogRow)=>{setItem(row);setQuery('');setPrice(priceInputText(row.price));setCost(row.cost_source==='sin_costo'?'':priceInputText(row.effective_cost));};
  const rates=ratesOf(data,provider,{example,addTax,pay}),average=ratesOf(data,provider,{example,addTax}).commissionRate,taxState=taxStateOf(data,provider);
  const at=(value:number,taxRate=rates.taxRate)=>simulateLaunch({price:value,unitCost:parseAmount(cost),discount:0,freeShipping,installmentSurcharge:0},{...rates,taxRate});
  const proposed=parseAmount(price),now=item?at(item.price):null,next=item&&proposed>0?at(proposed):null;
  const shown=(result:SimulationResult)=>roundAccount(result.price,result.lines.map(line=>-line.amount),result.profit,unit);
  const delta=now&&next?shown(next).result-shown(now).result:0,change=item?proposed-item.price:0;
  const chips=item?[[-10,'−10 %'],[-5,'−5 %'],[5,'+5 %'],[10,'+10 %']].map(([percent,text])=>[text as string,Math.round(item.price*(1+(percent as number)/100))] as const):[];
  const taxLabel=taxState==='pending'?(addTax?`Impuestos (${pctShort(example)} de ejemplo)`:'Impuestos (sin cargar)'):taxState==='zero'?'Impuestos (no pagás por venta)':taxState==='loaded'?`Impuestos (${pctShort(data.taxSetup!.percent)})`:'Impuestos';
  if(!rates.orders)return <div className="p-card p-empty">Necesitamos ventas de los últimos 60 días para conocer tus comisiones, impuestos y envíos.</div>;
  return <>
    <div className="p-card p-reveal p-mps" style={{marginBottom:16}}>
      <div className="p-mpsPick"><label className="p-search" style={{flex:1}}><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder={item?`${item.product_name} · cambiar de producto`:'Buscá un producto por nombre o SKU'} aria-label="Buscar producto"/></label></div>
      {query&&<ul className="p-mpsList">{matches.map(row=><li key={row.external_variant_id}><button type="button" onClick={()=>choose(row)}><b translate="no">{row.product_name}</b><small className="p-sub">{`${money(row.price)} · ${row.units_sold} vendidas en 60 días`}</small></button></li>)}{!matches.length&&<li className="p-sub" style={{padding:10}}>No encontramos productos con esa búsqueda.</li>}</ul>}
      {!item&&!query&&<div className="p-simu-start">{catalog.length?<><p className="p-sub">Elegí un producto para empezar.</p><div className="p-simChips">{catalog.slice(0,4).map(row=><button key={row.external_variant_id} type="button" onClick={()=>choose(row)}><span translate="no">{row.product_name}</span></button>)}</div></>:<p className="p-sub">Todavía no hay productos de este canal.</p>}</div>}
      {item&&<><div className="p-simu-inputs">
        <AmountField label="Precio nuevo" value={price} onChange={setPrice} prefix="$" hint={`Hoy está a ${money(item.price)}.`}/>
        <AmountField label="Costo por unidad" value={cost} onChange={setCost} prefix="$" placeholder="Sin costo cargado"/>
        <PayField options={payOptions(data.lines,provider)} average={average} value={pay} onChange={setPay}/>
        <div className="p-field"><span className="p-fieldLabel">Envío gratis</span><span className="p-simToggle"><button type="button" className={freeShipping?'p-on':''} onClick={()=>setFreeShipping(true)}>Sí</button><button type="button" className={freeShipping?'':'p-on'} onClick={()=>setFreeShipping(false)}>No</button></span><small className="p-sub">{freeShipping?`Envío promedio: ${money(rates.shippingPerOrder)}`:'Lo paga el cliente'}</small></div>
      </div>
      <div className="p-simChips" role="group" aria-label="Probar precios" style={{marginTop:10}}>{chips.map(([text,value])=><button type="button" key={text} className={proposed===value?'p-on':undefined} onClick={()=>setPrice(priceInputText(value))}>{text}</button>)}</div></>}
    </div>
    {item&&now&&next&&<>
      <div className={`p-card p-reveal p-mpsVerdict ${delta<0?'p-neg':delta>0?'p-pos':''}`} style={{marginBottom:16}} aria-live="polite">
        <h2>{!change?`Con el precio de hoy te quedan ${money(shown(now).result)} por venta`:!delta?'Con ese precio te queda lo mismo por venta':change>0?`Le subís ${money(change)} al precio y te quedan ${money(delta)} más por venta`:`Le bajás ${money(-change)} al precio y te quedan ${money(-delta)} menos por venta`}</h2>
        {change!==0&&<SalesMatchNote before={now.profit} after={next.profit} units={item.units_sold}/>}
      </div>
      <div className="p-grid p-g2 p-mpsCompare" style={{marginBottom:16}}>{([['HOY',now],['CON EL PRECIO NUEVO',next]] as const).filter((_,index)=>!index||change!==0).map(([title,result],index)=>{const account=shown(result);return <div className={`p-card p-reveal ${index?'p-mpsNew':''}`} key={title} style={{'--i':index} as CSSProperties}>
        <span className="p-eyebrowS">{title}</span>
        <div className="p-mpsPrice"><b className="p-mono">{money(result.price)}</b></div>
        <div className="p-mpsLines">{result.lines.map((line,position)=><div key={line.key} className={line.key==='taxes'&&taxState==='pending'?'p-tax-line':undefined}><span>{line.key==='taxes'?taxLabel:line.key==='product'&&!parseAmount(cost)?'Costo del producto (sin cargar)':line.label}</span><b className="p-mono p-neg">{money(-account.costs[position]+0)}</b></div>)}
          <div className="p-mpsTotal"><span>Te queda</span><b className={`p-mono ${account.result>=0?'p-pos':'p-neg'}`}>{money(account.result)}{result.margin!==null?<small className="p-sub"> · {pct(result.margin)}</small>:null}</b></div></div>
      </div>;})}</div>
      {taxState==='pending'?<TaxWarn title="Tus impuestos están en 0 %" money={money}><p>{`Si pagás ${pctShort(example)} de Ingresos Brutos, con el precio de hoy por cada venta te quedan ${money(at(item.price,example/100).profit)} en vez de ${money(at(item.price,0).profit)}.`}</p><TaxToggle on={addTax} onChange={setAddTax} label={`Ver con ${pctShort(example)} de Ingresos Brutos`}/></TaxWarn>:taxState?<TaxConfirmedLine setup={data.taxSetup!} money={money}/>:null}
      <div className="p-note p-reveal">{`Usamos las comisiones y el envío de tus ${rates.orders.toLocaleString('es-AR')} órdenes de ${label} de los últimos 60 días. Simular no cambia nada en tu tienda.`}</div>
    </>}
  </>;
}
