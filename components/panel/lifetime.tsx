'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowRight, Download } from 'lucide-react';
import { fileNameIn, panelLanguage, sayIn } from '../../lib/download-language';
import { FEW_CUSTOMERS, ifTheyReturned, type CustomerWorth } from '../../lib/lifetime';
import { lifetimeBook } from '../../lib/lifetime-book';
import { xlsxBook } from '../../lib/xlsx-file';
import type { LifetimeView } from '../../server/lifetime-view';
import { fullDate } from './customer-people';
import { MonthTable, ReturnTable } from './lifetime-months';
import { ProductPhoto } from './product-parts';
import '../../app/panel/area-operacion.css';
import '../../app/panel/area-productos.css';
import '../../app/panel/area-clientes.css';
import '../../app/panel/area-lifetime.css';

// Cuánto vale un cliente: cuánto te deja desde su primera compra, cuánto te costó conseguirlo y hasta cuánto te conviene pagar.
type Money=(value:number)=>string;
const count=(value:number)=>value.toLocaleString('es-AR');
const ofHundred=(rate:number)=>Math.round(rate*100);

// Hasta cuánto pagar por un cliente nuevo, con lo que se está pagando hoy marcado en la misma escala.
function Limit({limit,few,money}:{limit:NonNullable<CustomerWorth['limit']>;few:boolean;money:Money}) {
  const {now,state,max,good}=limit,cost=now.cost,scale=Math.max(max*1.35,(cost||0)*1.12),at=(value:number)=>`${value/scale*100}%`;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><h3>¿Hasta cuánto te conviene pagar por un cliente nuevo?</h3><span className="p-sub">En publicidad, con lo que te dejan los clientes que llegan ahora.</span></div></div>
    <div className={`p-lv-scale ${cost===null?'':'has-pin'}`} aria-hidden="true">
      {cost!==null&&<div className={`p-lv-pin is-${state}`} style={{'--x':at(cost)} as CSSProperties}><b><span>Hoy pagás</span> <span className="p-mono">{money(cost)}</span></b><i/></div>}
      <div className="p-lv-zones"><i className="is-g" style={{width:at(good)}}/><i className="is-a" style={{width:at(max-good)}}/><i className="is-r"/></div>
      <div className="p-lv-names"><span style={{width:at(good)}}>Ganás bien</span><span style={{width:at(max-good)}}>Ganás poco</span><span>Perdés</span></div>
    </div>
    <div className="p-lv-three">
      <div><small>Para ganar bien</small><b className="p-mono">{`Hasta ${money(good)}`}</b><span>De lo que te deja cada cliente, la mitad va a publicidad y la otra mitad te queda.</span></div>
      <div><small>Para no perder</small><b className="p-mono">{`Hasta ${money(max)}`}</b><span>Si pagás más que esto, cada cliente nuevo te hace perder plata.</span></div>
      <div className={state?`is-${state}`:''}><small>Lo que pagás hoy</small><b className="p-mono">{cost===null?'—':money(cost)}</b><span>{cost!==null?`${money(now.spend)} en publicidad ÷ ${count(now.customers)} clientes nuevos de los últimos ${now.days} días.`:now.days?`En los últimos ${now.days} días no hay gasto en publicidad.`:'Llegaron muy pocos clientes nuevos en estos meses para saberlo.'}</span></div>
    </div>
    {cost!==null&&<p className={`p-cl-verdict ${state==='r'?'is-bad':state==='a'?'is-warn':''}`}>{state==='g'?few?`Vas bien: con cada cliente nuevo te quedan ${money(max-cost)}.`:`Vas bien: con cada cliente nuevo te quedan ${money(max-cost)}. Tenés lugar para invertir más.`
      :state==='a'?`Ganás, pero poco: con cada cliente nuevo te quedan ${money(max-cost)}. Antes de invertir más, conviene bajar lo que pagás o lograr que vuelvan más.`
      :`Hoy conseguir un cliente te cuesta ${money(cost-max)} más de lo que te deja. Revisá tus campañas antes de seguir invirtiendo.`}</p>}
    <p className="p-cl-foot"><span>{limit.isRecent?`Cómo sale: la primera compra de los que llegaron en los últimos 90 días deja ${money(limit.first)}, en promedio.`:`Cómo sale: la primera compra deja ${money(limit.first)}, en promedio.`}</span> <span>{limit.later?`Le sumamos ${money(limit.later)} que dejan después, repartiendo entre todos lo que compran los que vuelven.`:'Todavía no volvió nadie, así que no sumamos nada más.'}</span></p>
  </div>;
}

// Con qué producto entró cada cliente y cuánto terminó dejando.
function Products({data,typical,money}:{data:CustomerWorth['products'];typical:number|null;money:Money}) {
  const [all,setAll]=useState(false);
  if(!data.rows.length)return null;
  const max=Math.max(...data.rows.map(row=>row.worth),1),rows=all?data.rows:data.rows.slice(0,6);
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><h3>¿Qué producto trae mejores clientes?</h3><span className="p-sub">Cuánto te dejó cada cliente, con todas sus compras, según lo primero que compró. Antes de publicidad.</span></div></div>
    {data.best&&typical!==null&&<p className="p-cl-verdict"><span translate="no">{data.best.name}</span>: <span>{`quien entra con este producto te deja ${money(data.best.worth-typical)} más que el promedio. Es un buen producto para tus anuncios.`}</span></p>}
    <ul className="p-cl-prods p-lv-prods">{rows.map(row=><li key={row.name}><ProductPhoto src={row.image}/>
      <div><div className="p-barLabel"><b translate="no" title={row.name}>{row.name}</b><b className="p-mono">{money(row.worth)}</b></div>
        <div className="p-barTrack p-lv-split"><i style={{width:`${Math.max(0,row.first)/max*100}%`}}/><i className="is-later" style={{width:`${Math.max(0,row.later)/max*100}%`}}/></div>
        <small><span>{`${count(row.customers)} clientes`}</span> · <span>{`${money(row.first)} la primera compra`}</span> · <span>{row.later?`después, ${money(row.later)}`:'nada después, por ahora'}</span></small></div></li>)}</ul>
    {data.rows.length>6&&<button type="button" className="p-linkBtn" onClick={()=>setAll(!all)}>{all?'Ver menos':`Ver ${data.rows.length-6} más`}</button>}
    <p className="p-lv-legend"><span><i/>Primera compra</span><span><i className="is-later"/>Compras siguientes</span></p>
    {data.few>0&&<p className="p-cl-foot">{data.few===1?'Falta 1 producto con el que entraron menos de 5 clientes: son muy pocos para sacar un promedio.':`Faltan ${data.few} productos con los que entraron menos de 5 clientes: son muy pocos para sacar un promedio.`}</p>}
  </div>;
}

// "¿Y si volvieran más?": con los clientes que ya tiene, cuánto más habría quedado.
function WhatIf({base,money,onNavigate}:{base:NonNullable<CustomerWorth['whatIf']>;money:Money;onNavigate:(section:string)=>void}) {
  const from=ofHundred(base.rate),top=Math.min(100,Math.max(40,from+20)),[value,setValue]=useState(Math.min(top,from+6)),result=ifTheyReturned(base,value<=from?base.rate:value/100);
  return <div className="p-card p-reveal">
    <div className="p-cardHead"><div><h3>¿Y si volvieran más?</h3><span className="p-sub">{`Hoy vuelven ${from} de cada 100. Mové el control para probar.`}</span></div></div>
    <label className="p-lv-slide"><span>{`Si volvieran ${value} de cada 100`}</span><input type="range" min={from} max={top} step={1} value={value} style={{'--fill':`${(value-from)/(top-from)*100}%`} as CSSProperties} onChange={event=>setValue(Number(event.target.value))}/></label>
    <div className="p-lv-more"><small>Te habrían quedado de más</small><b className="p-mono">{money(result.extra)}</b><span>{value<=from?'Es lo que pasa hoy.':`Con los mismos ${count(base.customers)} clientes de estos meses y sin gastar más en publicidad.`}</span></div>
    <p className="p-cl-line"><span>Cada cliente valdría</span><b className="p-mono">{money(result.worth)}</b></p>
    <p className="p-cl-line"><span>Lo que deja, en promedio, uno que vuelve</span><b className="p-mono">{money(base.perReturn)}</b></p>
    <button type="button" className="p-btn p-small p-lv-go" onClick={()=>onNavigate('clientes')}>Ver a quién escribirle <ArrowRight className="p-i" aria-hidden="true"/></button>
  </div>;
}

function WhenTheyReturn({repeat}:{repeat:CustomerWorth['repeat']}) {
  const windows=repeat.windows.filter(item=>item.eligible>0),max=Math.max(...windows.map(item=>item.rate||0),.01),[one,two,more]=repeat.counts;
  if(!windows.length)return null;
  return <div className="p-card p-reveal"><div className="p-cardHead"><div><h3>¿Cuándo vuelven?</h3><span className="p-sub">Cuántos volvieron dentro de cada plazo desde su primera compra.</span></div></div>
    <ul className="p-barList">{windows.map(item=><li key={item.days}>
      <div className="p-barLabel"><span>{`Dentro de ${item.days} días`}</span><b>{`${ofHundred(item.rate||0)} de cada 100`}</b></div>
      <div className="p-barTrack"><i style={{width:`${(item.rate||0)/max*100}%`}}/></div>
      <small className="p-sub">{`Sobre ${count(item.eligible)} clientes que ya tuvieron ese tiempo para volver`}</small>
    </li>)}</ul>
    <p className="p-cl-foot"><span>{one===1?'1 cliente compró una sola vez.':`${count(one)} clientes compraron una sola vez.`}</span> {two>0&&<span>{two===1?'1 compró dos veces.':`${count(two)} compraron dos veces.`}</span>} {more>0&&<span>{more===1?'1 compró tres veces o más.':`${count(more)} compraron tres veces o más.`}</span>}</p>
  </div>;
}

export default function LifetimeValue({money,onNavigate}:{money:Money;onNavigate:(section:string)=>void}) {
  const [data,setData]=useState<LifetimeView|null>(null),[error,setError]=useState(false),[file,setFile]=useState<'idle'|'busy'|'error'>('idle');
  useEffect(()=>{
    let cancelled=false;
    fetch('/api/insights/lifetime',{cache:'no-store'}).then(async response=>{
      if(!response.ok)throw new Error();
      const result=await response.json() as LifetimeView;
      if(!cancelled)setData(result);
    }).catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;};
  },[]);

  async function download() {
    if(!data)return;
    setFile('busy');
    try {
      const language=panelLanguage(),say=await sayIn(language),locale=language==='en'?'en-US':language==='pt'?'pt-BR':'es-AR';
      const monthName=(month:string)=>new Intl.DateTimeFormat(locale,{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(`${month}-15T12:00:00Z`));
      const url=URL.createObjectURL(new Blob([xlsxBook(lifetimeBook(data,say,monthName))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
      link.href=url;link.download=fileNameIn('rentia-cuanto-vale-un-cliente.xlsx',language,say);document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setFile('idle');
    } catch { setFile('error'); }
  }

  const total=data?.total,missing=total?total.customers-total.known:0;
  return <>
    <div className="p-head"><div>{data&&<div className="p-eyebrow">{`Clientes que llegaron desde el ${fullDate(`${data.start}T12:00:00Z`)}`}</div>}<h1>Cuánto vale un cliente</h1><p>Cuánto te deja desde su primera compra, cuánto te costó conseguirlo y hasta cuánto te conviene pagar.</p></div>
      {total&&total.customers>0&&<div className="p-actions"><button type="button" className="p-btn" disabled={file==='busy'} onClick={()=>void download()}><Download className="p-i" aria-hidden="true"/><span>{file==='busy'?'Preparando…':'Descargar Excel'}</span></button></div>}</div>
    {file==='error'&&<p className="p-sub p-warnLine" role="alert">No pudimos armar el Excel. Intentá de nuevo.</p>}
    {error&&<div className="p-notice p-warning" role="alert"><div><b>No pudimos calcular cuánto vale un cliente</b><p>Recargá la página para intentar de nuevo.</p></div></div>}
    {!data&&!error&&<div className="p-empty">Calculando lo que te deja cada cliente…</div>}
    {data&&total&&!total.customers&&<div className="p-empty">Todavía no hay clientes nuevos en los últimos 12 meses. Aparecen cuando tu tienda de Tiendanube o Shopify tiene ventas pagas.</div>}
    {data&&total&&total.customers>0&&<>
      {total.customers<FEW_CUSTOMERS&&<div className="p-note" style={{marginBottom:16}}>{total.customers===1?'Por ahora hay 1 solo cliente: estos números van a cambiar mucho con cada venta.':`Por ahora son solo ${count(total.customers)} clientes: estos números van a cambiar mucho con cada venta. Tomalos como una idea.`}</div>}
      {total.worth===null?<div className="p-notice p-warning" style={{marginBottom:16}}><div><b>Falta el costo de tus productos</b><p>Sin eso no podemos saber cuánto te deja cada cliente.</p></div><button type="button" className="p-btn p-small" onClick={()=>onNavigate('costos')}>Cargar costos</button></div>
        :missing>0&&<div className="p-note" style={{marginBottom:16}}>{missing===1?'A 1 cliente le falta el costo de algún producto que compró, así que no entra en los promedios.':`A ${count(missing)} de tus ${count(total.customers)} clientes les falta el costo de algún producto que compraron, así que no entran en los promedios.`}</div>}
      <div className="p-grid p-g4 p-cl-kpis" style={{marginBottom:16}}>
        <div className="p-card p-kpi p-hero p-reveal"><small>Te deja cada cliente</small><b className="p-mono">{total.worth===null?'—':money(total.worth)}</b><span className="p-sub"><span>Con todas sus compras, antes de publicidad y gastos fijos</span></span></div>
        <div className="p-card p-kpi p-reveal" style={{'--i':1} as CSSProperties}><small>Te costó conseguirlo</small><b className="p-mono">{total.cost===null?'—':money(total.cost)}</b><span className="p-sub">{total.cost===null?data.ads.connected?<span>Sin gasto en publicidad en estos meses</span>:<button type="button" className="p-linkBtn" onClick={()=>onNavigate('integraciones')}>Conectá tu publicidad para saberlo</button>:<span>{`${money(total.spend)} en publicidad ÷ ${count(total.customers)} clientes nuevos`}</span>}</span></div>
        <div className="p-card p-kpi p-reveal" style={{'--i':2} as CSSProperties}><small>{total.left!==null&&total.left<0?'Perdés por cliente':'Te queda por cliente'}</small><b className={`p-mono ${total.left===null?'':total.left<0?'p-lv-bad':'p-lv-good'}`}>{total.left===null?'—':money(Math.abs(total.left))}</b><span className="p-sub">{total.left!==null&&total.worth!==null&&<span>{`Por cada $\u00a01 de publicidad te volvieron $\u00a0${(total.worth/total.cost!).toFixed(2).replace('.',',')}`}</span>}</span></div>
        <div className="p-card p-kpi p-reveal" style={{'--i':3} as CSSProperties}><small>Vuelven a comprar</small><b>{`${ofHundred(data.repeat.rate)} de cada 100`}</b><span className="p-sub"><span>{!data.repeat.customers?'Todavía no volvió nadie':data.repeat.days===null?'Todavía volvieron muy pocos':`A los ${Math.round(data.repeat.days)} días, más o menos`}</span></span></div>
      </div>
      {data.limit&&<Limit limit={data.limit} few={total.customers<FEW_CUSTOMERS} money={money}/>}
      <MonthTable rows={data.months} money={money}/>
      <Products data={data.products} typical={total.worth} money={money}/>
      <div className="p-grid p-g2 p-lv-pair" style={{marginBottom:16}}>
        {data.whatIf&&<WhatIf base={data.whatIf} money={money} onNavigate={onNavigate}/>}
        <WhenTheyReturn repeat={data.repeat}/>
      </div>
      <ReturnTable cohorts={data.cohorts} money={money}/>
      <p className="p-cl-foot">{total.spend>0&&<span>Contamos todo lo que gastaste en Meta, Google y TikTok, aunque una parte les haya llegado a clientes que ya tenías.</span>} {data.ads.missingDays>0&&<span>{`Faltan ${data.ads.missingDays} días de publicidad en dólares porque no hay cotización.`}</span>} <span>De Mercado Libre no guardamos quién compra, así que esas ventas no entran.</span> {data.historySince&&<span>{`La primera compra es la primera desde que tenemos tus ventas (${fullDate(data.historySince)}).`}</span>}</p>
    </>}
  </>;
}
