'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { paymentChannels, paymentInsights, paymentTable, transferBase, transferDiscountResult, type PaymentInsight, type PaymentLine, type PaymentRow } from '../../lib/payment-costs';
import '../../app/panel/area-medios-de-pago.css';

// Medios de pago (Finanzas): cuánto te cobra cada forma de cobro y cada plan de cuotas, cuánto te deja
// cada venta y si te conviene un descuento por transferencia. Las reglas de cada número están en
// lib/payment-costs.ts; el escenario del descuento se guarda por tienda.
type Settings={discountPercent:number;sharePercent:number;transferFeePercent:number|null;updatedAt:string|null};
type Data={period:{days:number;since:string;until:string};historyFrom:string|null;currency:string;otherCurrency:number;lines:PaymentLine[];settings:Settings};

const pf=new Intl.NumberFormat('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1});
const pct=(value:number)=>`${pf.format(value*100)}%`;
const count=(value:number,one:string,many:string)=>`${value.toLocaleString('es-AR')} ${value===1?one:many}`;
const C={other:'rgba(255,255,255,.18)',fee:'#ff6678',keep:'#21d4c2'};

function FeeCell({row,money}:{row:PaymentRow;money:(value:number)=>string}) {
  if(!row.knownOrders)return <span className="p-mdp-missing">Falta el dato</span>;
  return <>
    <span className={row.fee?'p-mdp-red':''}>{row.fee?money(-row.fee):money(0)}</span>
    {row.missingOrders>0&&<small className="p-mdp-cellNote">sin dato en {count(row.missingOrders,'orden','órdenes')}</small>}
    {row.missingOrders===0&&row.estimatedOrders>0&&<small className="p-mdp-cellNote">{row.estimatedOrders===row.knownOrders?'estimada':`${row.estimatedOrders} estimada${row.estimatedOrders===1?'':'s'}`}</small>}
  </>;
}

function PayTable({rows,total,by,money}:{rows:PaymentRow[];total:PaymentRow;by:'medio'|'cuotas';money:(value:number)=>string}) {
  return <div className="p-mdp-tableWrap"><table className="p-mdp-table">
    <thead><tr><th>{by==='medio'?'Cómo pagó':'Cuotas'}</th><th>Órdenes</th><th>Vendiste</th><th>Te cobran</th><th>% de la venta</th><th>Te deja</th></tr></thead>
    <tbody>{rows.map(row=>{
      const fee=row.feeRate,keep=row.keepRate;
      const other=fee!==null&&keep!==null?Math.max(0,1-fee-keep):0;
      return <tr key={row.key}>
        <td>
          <b>{row.label}</b>{row.note&&<span className="p-mdp-dim"> · {row.note}</span>}
          {fee!==null&&keep!==null?<div className="p-mdp-bar" title={`De cada $ 100: $ ${Math.round(other*100)} de productos, envío e impuestos, $ ${Math.round(fee*100)} de comisión y $ ${Math.round(Math.max(0,keep)*100)} te quedan`}>
            <i style={{width:`${Math.min(100,other*100)}%`,background:C.other}}/>
            <i style={{width:`${Math.min(100,fee*100)}%`,background:C.fee}}/>
            <i style={{width:`${Math.max(0,keep*100)}%`,background:C.keep}}/>
          </div>:<div className="p-mdp-bar"/>}
        </td>
        <td data-label="Órdenes">{row.orders.toLocaleString('es-AR')}<small className="p-mdp-cellNote">{pct(row.share)} de la venta</small></td>
        <td data-label="Vendiste">{money(row.sales)}</td>
        <td data-label="Te cobran"><FeeCell row={row} money={money}/></td>
        <td data-label="% de la venta">{fee===null?<span className="p-mdp-missing">Falta el dato</span>:<span className={`p-chip ${fee>0.15?'p-r':fee>0.07?'p-a':'p-g'}`}>{pct(fee)}</span>}</td>
        <td data-label="Te deja">{keep===null?<span className="p-mdp-missing">Falta el dato</span>:<><b className={row.keep<0?'p-mdp-red':''}>{money(row.keep)}</b> <span className="p-mdp-dim">{pct(keep)}</span>{row.missingOrders>0&&<small className="p-mdp-cellNote">sin contar {count(row.missingOrders,'orden','órdenes')}</small>}</>}</td>
      </tr>;
    })}</tbody>
    <tfoot><tr>
      <td>Total</td><td data-label="Órdenes">{total.orders.toLocaleString('es-AR')}</td><td data-label="Vendiste">{money(total.sales)}</td>
      <td data-label="Te cobran" className={total.fee?'p-mdp-red':''}>{total.knownOrders?money(-total.fee):'Falta el dato'}</td>
      <td data-label="% de la venta">{total.feeRate===null?'—':pct(total.feeRate)}</td>
      <td data-label="Te deja">{total.keepRate===null?'—':<>{money(total.keep)} <span className="p-mdp-dim">{pct(total.keepRate)}</span></>}</td>
    </tr></tfoot>
  </table></div>;
}

function Insight({item,money,onNavigate}:{item:PaymentInsight;money:(value:number)=>string;onNavigate?:(section:string)=>void}) {
  const tone=item.tone==='amber'?'p-mdp-alertAmber':item.tone==='green'?'p-mdp-alertGreen':item.tone==='red'?'p-mdp-alertRed':'';
  let title='',text='';
  if(item.kind==='installments'){title=`Las ${item.label} te cuestan ${pct(item.rate!)} de la venta`;text=`Una tarjeta de crédito en 1 pago te cuesta ${pct(item.baseRate!)}. En una venta de ${money(item.ticket!)} (tu venta promedio) son ${money(item.extraPerTicket!)} más de comisión: es lo que pagás por ofrecer esas cuotas.`;}
  if(item.kind==='negative'){title=`${item.label}: perdés plata antes de la publicidad`;text=`En ${count(item.orders!,'venta','ventas')}, después de productos, envío, impuestos y comisión te quedó ${money(item.amount!)}.`;}
  if(item.kind==='cheapest'){title=`${item.label} es tu cobro más barato`;text=`Te cuesta ${pct(item.rate!)} de la venta. ${count(item.orders!,'venta','ventas')} de ${item.total!.toLocaleString('es-AR')} entraron así: si lo mostrás primero en el checkout, ganás margen sin bajar precios.`;}
  if(item.kind==='missing'){title=`Falta la comisión de ${count(item.orders!,'orden','órdenes')}`;text=`Son ${money(item.amount!)} de venta que no entran en los porcentajes. Cargá la comisión de ese medio de pago y se completa sola.`;}
  return <div className={`p-mdp-alert ${tone}`}><div>
    <b>{title}</b><p>{text}</p>
    {item.kind==='missing'&&onNavigate&&<button type="button" className="p-mdp-link" onClick={()=>onNavigate('configuracion')}>Ir a Envíos y comisiones</button>}
  </div></div>;
}

export default function PaymentCosts({query,period,money,canManage,onNavigate}:{query:string;period:string;money:(value:number)=>string;canManage:boolean;onNavigate?:(section:string)=>void}) {
  const [data,setData]=useState<Data|null>(null);
  const [error,setError]=useState(false);
  const [channel,setChannel]=useState<string|null>(null);
  const [tab,setTab]=useState<'medio'|'cuotas'>('medio');
  const [scenario,setScenario]=useState<Omit<Settings,'updatedAt'>|null>(null);
  const [saveState,setSaveState]=useState<''|'saving'|'saved'|'error'>('');
  const dirty=useRef(false);

  useEffect(()=>{
    let cancelled=false;
    void Promise.resolve().then(()=>{if(!cancelled){setData(null);setError(false);}});
    fetch(`/api/finance/payment-costs?${query}`,{cache:'no-store'}).then(async response=>{
      if(!response.ok)throw new Error();
      const result=await response.json() as Data;
      if(cancelled)return;
      setData(result);
      if(!dirty.current)setScenario({discountPercent:result.settings.discountPercent,sharePercent:result.settings.sharePercent,transferFeePercent:result.settings.transferFeePercent});
    }).catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;};
  },[query]);

  // Guarda el escenario un momento después del último cambio (solo quien puede editar Finanzas).
  useEffect(()=>{
    if(!scenario||!dirty.current||!canManage)return;
    const timer=setTimeout(()=>{
      setSaveState('saving');
      fetch('/api/finance/payment-costs',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(scenario)})
        .then(response=>setSaveState(response.ok?'saved':'error')).catch(()=>setSaveState('error'));
    },700);
    return ()=>clearTimeout(timer);
  },[scenario,canManage]);
  const change=(patch:Partial<Omit<Settings,'updatedAt'>>)=>{dirty.current=true;setSaveState('');setScenario(current=>current?{...current,...patch}:current);};

  const channels=useMemo(()=>data?paymentChannels(data.lines):[],[data]);
  // Por defecto, el canal propio con más venta (Mercado Libre cobra distinto y va aparte).
  const active=channel&&channels.some(item=>item.channel===channel)?channel:(channels.find(item=>item.channel!=='mercadolibre')||channels[0])?.channel||null;
  const info=channels.find(item=>item.channel===active)||null;
  const table=useMemo(()=>data&&active?paymentTable(data.lines,{channel:active,by:tab}):null,[data,active,tab]);
  const insights=useMemo(()=>data&&active?paymentInsights(data.lines,active):[],[data,active]);
  const transferFee=scenario?.transferFeePercent??null;
  const base=useMemo(()=>data&&active?transferBase(data.lines,active,transferFee===null?null:transferFee/100):null,[data,active,transferFee]);
  const result=base&&scenario?transferDiscountResult(base,{discount:scenario.discountPercent/100,share:scenario.sharePercent/100}):null;
  const showCalculator=Boolean(base&&active!=='mercadolibre'&&base.feeSales>0);

  return <>
    <div className="p-head"><div><div className="p-eyebrow">FINANZAS · {period}</div><h1>Medios de <em>pago</em></h1><p>Cuánto te cobra cada forma de cobro y cada plan de cuotas, y cuánto te deja cada venta.</p></div>
      {channels.length>1&&<div className="p-tabs" role="tablist" aria-label="Canal de venta">{channels.map(item=><button type="button" role="tab" key={item.channel} aria-selected={item.channel===active} className={item.channel===active?'p-on':''} onClick={()=>setChannel(item.channel)}>{item.label}</button>)}</div>}
    </div>
    {error&&<div className="p-notice p-warning" role="alert"><div><b>No pudimos cargar tus medios de pago</b><p>Recargá la página para intentar de nuevo.</p></div></div>}
    {!data&&!error&&<div className="p-empty">Sumando lo que te cobró cada medio de pago…</div>}
    {data&&!channels.length&&<div className="p-empty">No hay ventas pagas en este período.</div>}
    {data&&table&&info&&<div className="p-mdp-stack">
      <div className="p-card p-reveal">
        <div className="p-mdp-row" style={{marginBottom:12}}>
          <div>
            <span className="p-eyebrowS">CÓMO TE PAGAN · {info.label.toUpperCase()}</span>
            <h3 style={{marginTop:4}}>Cuánto te cuesta cada forma de cobro</h3>
            <div className="p-sub">“Te deja” es lo que queda después de productos, envío, impuestos y comisión, antes de publicidad y gastos fijos.</div>
          </div>
          <span className="p-mdp-spacer"/>
          <div className="p-tabs" role="tablist" aria-label="Agrupar por">
            <button type="button" role="tab" aria-selected={tab==='medio'} className={tab==='medio'?'p-on':''} onClick={()=>setTab('medio')}>Medio de pago</button>
            <button type="button" role="tab" aria-selected={tab==='cuotas'} className={tab==='cuotas'?'p-on':''} onClick={()=>setTab('cuotas')}>Cuotas</button>
          </div>
        </div>
        {active==='mercadolibre'&&<div className="p-note">En Mercado Libre, “Te cobran” es todo el cargo por venta: la comisión de Mercado Libre y lo que cuesta ofrecer cuotas. Mercado Libre no los informa por separado.</div>}
        {active==='shopify'&&<div className="p-note p-warn"><b>Falta el dato:</b> Shopify no nos dice con qué tarjeta ni en cuántas cuotas te pagaron, solo el medio de cobro (por ejemplo Mercado Pago). Por eso las cuotas aparecen “Sin dato”.</div>}
        {active!=='shopify'&&tab==='cuotas'&&info.installmentsMissing>0&&<div className="p-note p-warn"><b>Falta el dato de cuotas en {count(info.installmentsMissing,'orden','órdenes')}:</b> {active==='directa'?'en las ventas directas no se anota en cuántas cuotas pagaron.':'la plataforma no informó en cuántas cuotas pagaron.'}</div>}
        {tab==='cuotas'&&<p className="p-sub" style={{margin:'0 0 10px'}}>No sabemos si cada plan fue con o sin interés para el cliente: si la comisión de un plan es más alta que la de 1 pago, esa diferencia la pagaste vos.</p>}
        <PayTable rows={table.rows} total={table.total} by={tab} money={money}/>
        <div className="p-mdp-legend">
          <span><i style={{background:C.other}}/>Productos, envío e impuestos</span>
          <span><i style={{background:C.fee}}/>Comisión del medio de pago</span>
          <span><i style={{background:C.keep}}/>Te queda</span>
        </div>
        <details className="p-mdp-rules">
          <summary>Cómo se calcula cada número</summary>
          <ul>
            <li><b>Órdenes y Vendiste:</b> las ventas pagas y no canceladas del período, por el total que pagó el cliente{data.otherCurrency?` (${count(data.otherCurrency,'venta','ventas')} en otra moneda no se cuentan)`:''}.</li>
            <li><b>Te cobran:</b> la misma comisión que usa tu ganancia: la real que informa {active==='mercadolibre'?'Mercado Libre':'la plataforma'} o la que cargaste; si no hay, la tarifa pública de Pago Nube o tu regla de comisión (“estimada”). Las transferencias y el efectivo que cobrás directo no tienen comisión, aunque tengas cargado un % general.</li>
            <li><b>% de la venta:</b> lo que te cobran dividido lo que vendiste, solo con las órdenes que tienen la comisión.</li>
            <li><b>Te deja:</b> lo que vendiste menos productos, envío, impuestos y comisión. Sin publicidad ni gastos fijos.</li>
            {table.total.productCostMissing>0&&<li><b>Ojo:</b> {count(table.total.productCostMissing,'orden tiene','órdenes tienen')} productos sin costo cargado: lo que te deja puede ser menor.</li>}
          </ul>
        </details>
      </div>

      <div className={showCalculator?'p-mdp-split':''}>
        {showCalculator&&base&&scenario&&result&&<div className="p-card p-reveal" style={{'--i':1} as CSSProperties}>
          <span className="p-eyebrowS">PROBÁ UN DESCUENTO POR TRANSFERENCIA</span>
          <h3 style={{margin:'4px 0 12px'}}>¿Te conviene ofrecer un descuento a los que pagan por transferencia?</h3>
          <label className="p-mdp-row" htmlFor="p-mdp-discount"><span className="p-mdp-muted">Descuento por transferencia</span><span className="p-mdp-spacer"/><b>{pf.format(scenario.discountPercent)}%</b></label>
          <input id="p-mdp-discount" className="p-mdp-range" type="range" min={0} max={30} step={0.5} value={scenario.discountPercent} style={{'--fill':`${scenario.discountPercent/30*100}%`} as CSSProperties} onChange={event=>change({discountPercent:Number(event.target.value)})}/>
          <label className="p-mdp-row" htmlFor="p-mdp-share" style={{marginTop:8}}><span className="p-mdp-muted">De los que pagan con tarjeta u otro medio con comisión, cuántos se pasarían</span><span className="p-mdp-spacer"/><b>{Math.round(scenario.sharePercent)} de cada 100</b></label>
          <input id="p-mdp-share" className="p-mdp-range" type="range" min={0} max={100} step={1} value={scenario.sharePercent} style={{'--fill':`${scenario.sharePercent}%`} as CSSProperties} onChange={event=>change({sharePercent:Number(event.target.value)})}/>
          {!base.transferRateKnown&&<div className="p-mdp-row" style={{marginTop:10}}>
            <span className="p-mdp-muted">No tuviste ventas por transferencia en el período. ¿Cuánto te cobran por cada una?</span><span className="p-mdp-spacer"/>
            <span className="p-input p-mdp-pctInput"><input type="number" inputMode="decimal" min={0} max={20} step={0.1} aria-label="Comisión por transferencia (%)" value={scenario.transferFeePercent??0} onChange={event=>change({transferFeePercent:Math.min(20,Math.max(0,Number(event.target.value)||0))})}/>%</span>
          </div>}
          <div className="p-mdp-mini" style={{marginTop:14}}>
            <small>Resultado con las ventas del período</small>
            <b className={result.net>=0?'p-mdp-green':'p-mdp-red'}>{result.net>=0?`Ganás ${money(result.net)} más`:`Perdés ${money(-result.net)}`}</b>
            <span>
              Los medios con comisión te cuestan {pct(base.feeRate)} y la transferencia {pct(base.transferFeeRate)}{base.transferRateKnown?'':' (lo que cargaste)'}.
              {' '}Se pasarían {money(result.moved)} de venta ({result.gainFromMoved>=0?`ganás ${money(result.gainFromMoved)}`:`perdés ${money(-result.gainFromMoved)}`}){base.transferSales>0?` y les das el descuento a ${money(base.transferSales)} que ya pagaban por transferencia (${money(-result.costOnExisting)})`:''}.
            </span>
          </div>
          {result.breakEven!==null&&<p className="p-mdp-breakEven">{result.breakEven>0?<>Con {Math.round(scenario.sharePercent)} de cada 100 que se pasan, el descuento que te deja la misma ganancia es <b>{pf.format(result.breakEven*100)}%</b>. Más que eso, perdés.</>:<>La transferencia no te sale más barata que los otros medios: cualquier descuento te hace perder.</>}</p>}
          <p className="p-sub" style={{margin:'8px 0 0'}}>No cuenta ventas nuevas que pueda traer el descuento. {canManage?saveState==='saving'?'Guardando…':saveState==='saved'?'Guardado para todo el equipo.':saveState==='error'?'No pudimos guardar el escenario.':'Lo que elijas queda guardado para todo el equipo.':'Podés probar valores: solo quien edita Finanzas los guarda.'}</p>
        </div>}
        <div className="p-card p-reveal" style={{'--i':2} as CSSProperties}>
          <span className="p-eyebrowS">LO QUE HAY QUE SABER</span>
          <div className="p-mdp-stack" style={{marginTop:10}}>
            {insights.length?insights.map(item=><Insight key={item.kind} item={item} money={money} onNavigate={onNavigate}/>):<p className="p-sub" style={{margin:0}}>Con las ventas de este período no hay diferencias para marcar.</p>}
            {active==='mercadolibre'&&<p className="p-sub" style={{margin:0}}>En Mercado Libre no podés ofrecer un descuento por otro medio de pago: por eso acá no está la prueba de la transferencia.</p>}
          </div>
        </div>
      </div>
    </div>}
  </>;
}
