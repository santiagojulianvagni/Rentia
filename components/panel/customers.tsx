'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { Download } from 'lucide-react';
import { customerBook } from '../../lib/customer-book';
import type { SaleGroup, Share } from '../../lib/customer-insights';
import { fileNameIn, panelLanguage, sayIn } from '../../lib/download-language';
import { channelLabel } from '../../lib/payment-costs';
import { xlsxBook } from '../../lib/xlsx-file';
import type { CustomersView, PeopleView } from '../../server/customers-view';
import CustomerPeople, { fullDate } from './customer-people';
import CustomerProducts from './customer-products';
import { CustomerMap, WhenTheyBuy } from './customer-when-where';
import { useSeesProfit } from '../../app/panel/shared';
import '../../app/panel/area-operacion.css';
import '../../app/panel/area-carritos.css';
import '../../app/panel/area-productos.css';
import '../../app/panel/area-clientes.css';

// Clientes: quiénes te compran, cuánto dejan los nuevos y los que vuelven, a quién escribirle para que vuelva, qué compran,
// desde dónde, cómo pagan y cuándo.
type Money=(value:number)=>string;
const pct=(value:number)=>`${Math.round(value*100)} %`;
const count=(value:number)=>value.toLocaleString('es-AR');
const LOGOS:Record<string,string>={tiendanube:'/brands/tiendanube-icon.png',shopify:'/brands/shopify.svg',mercadolibre:'/brands/mercado-libre-icon.png'};
// Con menos ventas que esto en el período anterior, comparar no dice nada.
const MIN_COMPARE=5;

function BarList({title,note,rows,money}:{title:string;note?:string;rows:Share[];money:Money}) {
  if(!rows.length)return null;
  const max=Math.max(...rows.map(row=>row.orders));
  return <div className="p-card p-reveal"><div className="p-cardHead"><div><h3>{title}</h3>{note&&<span className="p-sub">{note}</span>}</div></div>
    <ul className="p-barList">{rows.map(row=><li key={row.name}>
      <div className="p-barLabel"><span title={row.name}>{row.name}</span><b className="p-mono">{pct(row.share)}</b></div>
      <div className="p-barTrack"><i style={{width:`${max?row.orders/max*100:0}%`}}/></div>
      <small className="p-sub">{`${count(row.orders)} ${row.orders===1?'orden':'órdenes'} · ${money(row.revenue)}`}</small>
    </li>)}</ul>
  </div>;
}

// "6 más que en el período anterior": en personas, no en porcentajes.
function Change({now,before}:{now:number;before:number|undefined}) {
  if(before===undefined)return null;
  const diff=now-before;
  return <small className={`p-cl-change ${diff>0?'is-up':diff<0?'is-down':''}`}>{diff>0?`${count(diff)} más que en el período anterior`:diff<0?`${count(-diff)} menos que en el período anterior`:'Igual que en el período anterior'}</small>;
}

// Lo que deja un cliente nuevo contra uno que vuelve, por venta y antes de los gastos fijos.
function Worth({first,again,adSpend,newCount,money}:{first:SaleGroup;again:SaleGroup;adSpend:number;newCount:number;money:Money}) {
  const each=(group:SaleGroup)=>group.known?{sale:group.knownRevenue/group.known,profit:group.profit/group.known}:null;
  const fresh=each(first),back=each(again),missing=first.orders-first.known+again.orders-again.known;
  if(!fresh&&!back)return missing?<div className="p-note" style={{marginBottom:16}}>Cargá el costo de tus productos para ver cuánto te deja un cliente nuevo y cuánto uno que vuelve.</div>:null;
  const ads=adSpend>0&&newCount?adSpend/newCount:null,left=fresh&&(ads===null?fresh.profit:fresh.profit-ads);
  const row=(label:string,value:string,tone='')=><div className={`p-cl-line ${tone}`}><span>{label}</span><b className="p-mono">{value}</b></div>;
  const result=(value:number)=><div className={`p-cl-line is-total ${value<0?'is-bad':'is-good'}`}><span>{value<0?'Perdés':'Te queda'}</span><b className="p-mono">{money(Math.abs(value))}</b></div>;
  const verdict=left===null?null:back===null?left<0?`Conseguir un cliente nuevo te cuesta ${money(-left)} más de lo que te deja su primera compra. Lo recuperás solo si vuelve.`:null
    :back.profit>Math.max(0,left)*1.2?`Una venta a alguien que vuelve te deja ${money(back.profit-left)} más que una a un cliente nuevo: por eso conviene escribirles.`
    :left<0?`Conseguir un cliente nuevo te cuesta ${money(-left)} más de lo que te deja su primera compra. Lo recuperás solo si vuelve.`:null;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><h3>¿Cuánto te deja cada uno?</h3><span className="p-sub">Por venta, en promedio, con tus costos, envíos, comisiones e impuestos.</span></div></div>
    <div className="p-cl-worth">
      <section><h4>Un cliente nuevo</h4>
        {fresh?<>{row('Compra',money(fresh.sale))}{row('Te deja la venta',money(fresh.profit))}{ads!==null&&row('Publicidad para conseguirlo',`-${money(ads)}`,'is-minus')}{result(left!)}</>:<p className="p-sub">{first.orders?'A sus ventas les falta el costo del producto.':'Nadie compró por primera vez en este período.'}</p>}
      </section>
      <section><h4>Uno que vuelve</h4>
        {back?<>{row('Compra',money(back.sale))}{row('Te deja la venta',money(back.profit))}{ads!==null&&row('Publicidad para conseguirlo','Ya lo tenías','is-text')}{result(back.profit)}</>:<p className="p-sub">{again.orders?'A sus ventas les falta el costo del producto.':'Nadie volvió a comprar en este período.'}</p>}
      </section>
    </div>
    {verdict&&<p className="p-cl-verdict">{verdict}</p>}
    <p className="p-cl-foot">{adSpend<=0&&<span>En estos días no hay gasto en Meta, Google ni TikTok.</span>}{ads!==null&&<span>Repartimos todo lo que gastaste en Meta, Google y TikTok entre los clientes nuevos.</span>}{again.known>0&&again.known<5&&<> <span>{`Son pocas ventas de clientes que vuelven (${again.known}): el promedio puede cambiar mucho.`}</span></>}{missing>0&&<> <span>{missing===1?'1 venta quedó afuera porque le falta el costo del producto.':`${count(missing)} ventas quedaron afuera porque les falta el costo del producto.`}</span></>}</p>
  </div>;
}

function Channels({rows,money}:{rows:CustomersView['channels'];money:Money}) {
  const profit=useSeesProfit(),meli=rows.some(row=>row.provider==='mercadolibre');
  if(rows.length<2&&!meli)return null;
  const max=Math.max(...rows.map(row=>row.orders));
  return <div className="p-card p-reveal"><div className="p-cardHead"><div><h3>Por qué canal te compran</h3><span className="p-sub">Todas las ventas del período.</span></div></div>
    <ul className="p-barList">{rows.map(row=><li key={row.provider}>
      <div className="p-barLabel"><span className="p-cl-chan"><img src={LOGOS[row.provider]||'/brands/local.svg'} alt=""/>{channelLabel(row.provider)}</span><b className="p-mono">{money(row.revenue)}</b></div>
      <div className="p-barTrack"><i style={{width:`${row.orders/max*100}%`}}/></div>
      <small className="p-sub">{`${count(row.orders)} ${row.orders===1?'orden':'órdenes'}`}{profit&&row.known>0&&<> · <span>{`te deja ${money(row.profit/row.known)} por venta`}</span></>}</small>
    </li>)}</ul>
    {meli&&<p className="p-op-how">De Mercado Libre no guardamos quién compra: esas ventas cuentan en los horarios y los medios de pago, pero no como clientes nuevos ni como los que vuelven.</p>}
  </div>;
}

export default function Customers({query,period,money}:{query:string;period:string;money:Money}) {
  const [data,setData]=useState<CustomersView|null>(null),[error,setError]=useState(false);
  const [people,setPeople]=useState<PeopleView|null>(null),[peopleError,setPeopleError]=useState(false),[file,setFile]=useState<'idle'|'busy'|'error'>('idle');
  useEffect(()=>{
    let cancelled=false;
    void Promise.resolve().then(()=>{if(!cancelled){setData(null);setError(false);}});
    fetch(`/api/insights/customers?${query}`,{cache:'no-store'}).then(async response=>{
      if(!response.ok)throw new Error();
      const result=await response.json() as CustomersView;
      if(!cancelled)setData(result);
    }).catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;};
  },[query]);
  const loadPeople=useCallback(async(all=false)=>{
    const response=await fetch(`/api/insights/customers/people${all?'?all=1':''}`,{cache:'no-store'});
    if(!response.ok)throw new Error();
    return await response.json() as PeopleView;
  },[]);
  // No depende del período: se pide una sola vez.
  useEffect(()=>{let cancelled=false;loadPeople().then(result=>{if(!cancelled)setPeople(result);}).catch(()=>{if(!cancelled)setPeopleError(true);});return ()=>{cancelled=true;};},[loadPeople]);
  const reloadPeople=useCallback(()=>loadPeople().then(setPeople).catch(()=>undefined),[loadPeople]);

  async function download() {
    if(!data)return;
    setFile('busy');
    try {
      const full=await loadPeople(true),language=panelLanguage(),say=await sayIn(language);
      const url=URL.createObjectURL(new Blob([xlsxBook(customerBook(full.all||[],full.products,data.geo.provinces,say))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
      link.href=url;link.download=fileNameIn('rentia-clientes.xlsx',language,say);document.body.append(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setFile('idle');
    } catch { setFile('error'); }
  }

  const profit=useSeesProfit(),c=data?.customers,previous=data?.previous&&data.previous.orders>=MIN_COMPARE?data.previous:undefined;
  const store=data?data.channels.filter(row=>row.provider==='tiendanube'||row.provider==='shopify').reduce((sum,row)=>sum+row.orders,0):0,unknown=data?Math.max(0,store-data.totals.identifiedOrders):0;
  return <>
    <div className="p-head"><div><div className="p-eyebrow">{period}</div><h1>Clientes</h1><p>{profit?'Quiénes te compran, cuánto te dejan y a quién escribirle para que vuelva.':'Quiénes te compran y a quién escribirle para que vuelva.'}</p></div>
      {profit&&people&&people.count>0&&data&&<div className="p-actions"><button type="button" className="p-btn" disabled={file==='busy'} onClick={()=>void download()}><Download className="p-i" aria-hidden="true"/><span>{file==='busy'?'Preparando…':'Descargar Excel'}</span></button></div>}</div>
    {file==='error'&&<p className="p-sub p-warnLine" role="alert">No pudimos armar el Excel. Intentá de nuevo.</p>}
    {error&&<div className="p-notice p-warning" role="alert"><div><b>No pudimos cargar tus clientes</b><p>Recargá la página para intentar de nuevo.</p></div></div>}
    {!data&&!error&&<div className="p-empty">Armando el perfil de tus clientes…</div>}
    {data&&!data.totals.orders&&<div className="p-empty" style={{marginBottom:16}}>No hay ventas pagas en este período. Elegí uno más largo.</div>}
    {data&&c&&data.totals.orders>0&&<>
      {store>0&&unknown/store>.05&&<div className="p-note" style={{marginBottom:16}}>{`A ${count(unknown)} de tus ${count(store)} ventas de la tienda les falta el dato del comprador, así que no cuentan como clientes. Se completan solas cuando se actualizan.`}</div>}
      {c.total>0&&<>
        <div className="p-grid p-g4 p-cl-kpis" style={{marginBottom:16}}>
          <div className="p-card p-kpi p-hero p-reveal"><small>Clientes que compraron</small><b className="p-mono">{count(c.total)}</b><span className="p-sub"><Change now={c.total} before={previous?.total}/></span></div>
          <div className="p-card p-kpi p-reveal" style={{'--i':1} as CSSProperties}><small>Nuevos</small><b className="p-mono">{count(c.newCount)}</b><span className="p-sub"><span>{`${pct(c.newCount/c.total)} de los que compraron`}</span><Change now={c.newCount} before={previous?.newCount}/></span></div>
          <div className="p-card p-kpi p-reveal" style={{'--i':2} as CSSProperties}><small>Volvieron a comprar</small><b className="p-mono">{count(c.returningCount)}</b><span className="p-sub"><span>{c.both?c.both===c.returningCount?'Su primera compra también fue en este período':c.both===1?'1 de ellos también hizo su primera compra en este período':`${count(c.both)} de ellos también hicieron su primera compra en este período`:`${pct(c.returningCount/c.total)} de los que compraron`}</span><Change now={c.returningCount} before={previous?.returningCount}/></span></div>
          <div className="p-card p-kpi p-reveal" style={{'--i':3} as CSSProperties}><small>Gasto por cliente</small><b className="p-mono">{money(c.revenuePerCustomer)}</b><span className="p-sub"><span>{c.ordersPerCustomer<1.005?'1 compra cada uno':`${c.ordersPerCustomer.toFixed(2).replace('.',',')} compras cada uno`}</span>{previous&&<small className="p-cl-change">{`Antes: ${money(previous.revenuePerCustomer)}`}</small>}</span></div>
        </div>
        {profit&&<Worth first={c.first} again={c.again} adSpend={data.adSpend} newCount={c.newCount} money={money}/>}
      </>}
    </>}

    {peopleError&&<div className="p-notice p-warning" role="alert" style={{marginBottom:16}}><div><b>No pudimos armar la lista de personas</b><p>Recargá la página para intentar de nuevo.</p></div></div>}
    {!people&&!peopleError&&data&&<div className="p-empty" style={{marginBottom:16}}>Buscando a quién escribirle…</div>}
    {people&&people.count>0&&<><CustomerPeople data={people} money={money} onReload={reloadPeople}/><CustomerProducts data={people.products} since={people.since}/></>}

    {data&&data.totals.orders>0&&<>
      <WhenTheyBuy days={data.days.map(day=>day.orders)} hours={data.hours.map(hour=>hour.orders)} orders={data.totals.orders} period={period}/>
      {data.geo.withPlace>0&&<CustomerMap geo={data.geo} money={money}/>}
      <div className="p-cl-how">
        <Channels rows={data.channels} money={money}/>
        <BarList title="Cómo pagan" rows={data.payments} money={money}/>
        <BarList title="En cuántas cuotas" rows={data.installments} money={money}/>
        <BarList title="Cómo lo reciben" rows={data.shipping} money={money}/>
        <BarList title="Desde qué compran" note="Solo Tiendanube lo informa." rows={data.devices} money={money}/>
      </div>
      <p className="p-ct-foot">{`“Nuevo” es quien compró por primera vez en este período. Contamos desde la primera venta que importamos (${data.historySince?fullDate(data.historySince):'—'}): si alguien te compró antes, lo vemos como nuevo.`} <span>De cada comprador guardamos solo un código, nunca su nombre, su mail ni su teléfono.</span></p>
    </>}
  </>;
}
