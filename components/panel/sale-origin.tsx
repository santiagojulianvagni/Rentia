'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import RpSelect from './rp-select';
import CustomerOrigin from './customer-origin';
import { ARRIVAL_INFO, ARRIVAL_KEYS, MAX_SALES, arrivalTips, maybeCovered, unnamedProfit, withAdSpend, type AdSpendRow, type ArrivalGroup, type ArrivalReport, type ArrivalRow } from '../../lib/sale-origin';
import '../../app/panel/area-llegada.css';

// Por dónde llegaron las ventas del período (lib/sale-origin.ts): qué vende cada canal, campaña y anuncio,
// y por dónde entró cada venta. La tercera pestaña es el valor de cada cliente según su origen.
type Money=(value:number)=>string;
type Tab='vende'|'ventas'|'clientes';
const TABS:Array<[Tab,string]>=[['vende','Qué te vende'],['ventas','Cada venta'],['clientes','Valor por cliente']];
const PAGE=20;
const count=(value:number)=>value.toLocaleString('es-AR');

type Line={orders:number;revenue:number;profit:number;spend:number|null;result:number|null;unsure?:boolean};
function Cells({line,money,paid}:{line:Line;money:Money;paid:boolean}) {
  const tone=line.result===null||line.unsure?'p-sub':line.result<0?'p-neg':'p-pos';
  return <>
    <td className="p-r p-mono" data-label="Ventas">{count(line.orders)}</td>
    <td className="p-r p-mono" data-label="Vendiste">{money(line.revenue)}</td>
    <td className="p-r p-mono" data-label="Te dejaron">{money(line.profit)}</td>
    <td className="p-r p-mono" data-label="Gastaste">{line.spend===null?<span className="p-sub">{paid?'Falta el dato':'—'}</span>:money(line.spend)}</td>
    <td className="p-r p-mono" data-label="Resultado"><b className={tone}>{line.unsure?'No se sabe':line.result===null?'—':money(line.result)}</b></td>
  </>;
}

const groupName=(group:ArrivalGroup)=>group.kind==='noName'?'El link no dice la campaña':group.kind==='manual'?'Gasto que cargaste a mano':group.name;
const Toggle=({open,onClick,children}:{open:boolean;onClick:()=>void;children:React.ReactNode})=><button type="button" className="p-lle-open" aria-expanded={open} onClick={onClick}><ChevronRight className="p-i" aria-hidden="true"/>{children}</button>;

function GroupRows({row,group,money,adSpend,onOpen}:{row:ArrivalRow;group:ArrivalGroup;money:Money;adSpend:AdSpendRow[]|'loading'|'error'|null;onOpen:()=>void}) {
  const [open,setOpen]=useState(false);
  const paid=Boolean(row.ad),name=groupName(group);
  const label=name?<span translate={group.name&&row.key!=='social'?'no':undefined}>{name}</span>:<span>Sin nombre</span>;
  const live=row.key==='meta_ads'&&group.ids.length>0;
  const ads=Array.isArray(adSpend)?withAdSpend(group,adSpend):group.ads;
  // Las ventas sin campaña o sin anuncio también podrían ser de cualquiera de estos anuncios.
  const hidden=unnamedProfit(row.groups)+ads.reduce((sum,ad)=>sum+(ad.name?0:ad.profit),0);
  const canOpen=group.kind==='campaign'&&(live||ads.some(ad=>ad.name));
  return <>
    <tr className="p-lle-l1"><td>{canOpen?<Toggle open={open} onClick={()=>{setOpen(value=>!value);if(live)onOpen();}}>{label}</Toggle>:<span className="p-lle-name">{label}</span>}</td><Cells line={group} money={money} paid={paid&&group.kind!=='noName'}/></tr>
    {open&&live&&adSpend==='loading'&&<tr className="p-lle-l2 p-lle-wide"><td colSpan={6} className="p-sub">Buscando en Meta cuánto gastó cada anuncio…</td></tr>}
    {open&&live&&adSpend==='error'&&<tr className="p-lle-l2 p-lle-wide"><td colSpan={6} className="p-sub">Meta no nos respondió cuánto gastó cada anuncio. Probá de nuevo en un rato.</td></tr>}
    {open&&ads.map(ad=>{const result=ad.spend===null?null:ad.profit-ad.spend;return <tr className="p-lle-l2" key={ad.key}><td>{ad.name?<span translate="no">{ad.name}</span>:<span>El link no dice el anuncio</span>}</td><Cells line={{...ad,result,unsure:maybeCovered(result,hidden)}} money={money} paid={paid}/></tr>;})}
    {open&&!ads.length&&Array.isArray(adSpend)&&<tr className="p-lle-l2 p-lle-wide"><td colSpan={6} className="p-sub">No hay anuncios con gasto ni ventas en este período.</td></tr>}
  </>;
}

function Sells({report,query,money,onNavigate}:{report:ArrivalReport;query:string;money:Money;onNavigate:(section:string)=>void}) {
  const [open,setOpen]=useState<Set<string>>(()=>new Set(report.rows[0]?.groups.length?[report.rows[0].key]:[]));
  const [adSpend,setAdSpend]=useState<AdSpendRow[]|'loading'|'error'|null>(null);
  const loadAds=()=>{
    if(adSpend==='loading'||Array.isArray(adSpend))return;
    setAdSpend('loading');
    fetch(`/api/insights/arrivals/ads?${query}`,{cache:'no-store'}).then(async response=>{if(!response.ok)throw new Error();setAdSpend((await response.json() as {ads:AdSpendRow[]}).ads);}).catch(()=>setAdSpend('error'));
  };
  const toggle=(key:string)=>setOpen(current=>{const next=new Set(current);if(!next.delete(key))next.add(key);return next;});
  const tips=arrivalTips(report),sold=report.rows.filter(row=>row.orders>0),meta=report.meta;
  const top=Math.max(1,meta?.claimed||0,meta?.arrived||0);
  if(!report.rows.length)return <div className="p-empty">No hay ventas de tu tienda online en este período.</div>;
  return <>
    <div className="p-card p-reveal p-lle-gap">
      <div className="p-cardHead"><div><h3>{report.total===1?'1 venta de tu tienda online':`${count(report.total)} ventas de tu tienda online`}</h3><span className="p-sub">{report.total?`De ${count(report.known)} sabemos por dónde llegaron`:'Todavía no hay ventas en este período'}</span></div></div>
      {sold.length>0&&<><div className="p-lle-bar" aria-hidden="true">{sold.map(row=><i key={row.key} style={{flexGrow:row.orders,background:row.color}}/>)}</div>
      <ul className="p-lle-keys">{sold.map(row=><li key={row.key}><i style={{background:row.color}}/><span>{row.label}</span><b className="p-mono">{count(row.orders)}</b></li>)}</ul></>}
      {report.outside>0&&<p className="p-lle-foot">{report.outside===1?'No contamos 1 venta de Mercado Libre o cargada a mano: esas no entran por un link de tu tienda.':`No contamos ${count(report.outside)} ventas de Mercado Libre o cargadas a mano: esas no entran por un link de tu tienda.`}</p>}
    </div>

    <div className="p-card p-reveal p-lle-gap">
      <div className="p-cardHead"><div><h3>Qué te dejó cada uno</h3><span className="p-sub">Tocá uno para ver sus campañas, y una campaña para ver sus anuncios</span></div></div>
      <div className="p-tableWrap p-lle-wrap"><table className="p-lle-table">
        <thead><tr><th>Por dónde llegaron</th><th className="p-r">Ventas</th><th className="p-r">Vendiste</th><th className="p-r">Te dejaron</th><th className="p-r">Gastaste en anuncios</th><th className="p-r">Resultado</th></tr></thead>
        <tbody>{report.rows.map(row=>{const isOpen=open.has(row.key),label=<><i className="p-lle-dot" style={{background:row.color}}/><b>{row.label}</b></>;return <Fragment key={row.key}>
          <tr className="p-lle-l0"><td>{row.groups.length?<Toggle open={isOpen} onClick={()=>toggle(row.key)}>{label}</Toggle>:<span className="p-lle-name">{label}</span>}</td><Cells line={row} money={money} paid={Boolean(row.ad)}/></tr>
          {isOpen&&row.groups.map(group=><GroupRows key={group.key} row={row} group={group} money={money} adSpend={adSpend} onOpen={loadAds}/>)}
        </Fragment>;})}</tbody>
      </table></div>
      <p className="p-lle-foot">“Te dejaron” es la ganancia de esas ventas antes de pagar los anuncios. El resultado le resta lo que gastaste.{report.unknown>0?' Las ventas que no sabemos de dónde llegaron no se le suman a ninguna campaña, así que alguna puede haber vendido más.':''}{report.rows.some(row=>row.groups.some(group=>group.unsure))?' Donde dice “No se sabe”, puede haber traído alguna de las ventas que no dicen de qué campaña vinieron.':''}</p>
      {report.costsMissing>0&&<p className="p-warnLine">{report.costsMissing===1?'A 1 venta le falta el costo de algún producto: lo que te dejó puede ser menos.':`A ${count(report.costsMissing)} ventas les falta el costo de algún producto: lo que te dejaron puede ser menos.`} <button type="button" className="p-linkBtn" onClick={()=>onNavigate('costos')}>Completar costos</button></p>}
    </div>

    <div className="p-lle-two">
      {meta&&<div className="p-card p-reveal"><div className="p-cardHead"><h3>Lo que dice Meta y lo que llegó</h3></div>
        <div className="p-lle-vs"><span>Meta se anota</span><div><i style={{width:`${meta.claimed/top*100}%`,background:'var(--dim)'}}/></div><b className="p-mono">{count(meta.claimed)}</b></div>
        <div className="p-lle-vs"><span>Vimos llegar</span><div><i style={{width:`${meta.arrived/top*100}%`,background:ARRIVAL_INFO.meta_ads.color}}/></div><b className="p-mono">{count(meta.arrived)}</b></div>
        <p className="p-lle-foot">{meta.claimed>meta.arrived?'Meta también se anota ventas de gente que vio el anuncio y no lo tocó. Las que vimos llegar entraron a tu tienda desde un anuncio.':'Vimos llegar desde tus anuncios al menos las mismas ventas que se anota Meta.'}</p>
      </div>}
      {tips.length>0&&<div className="p-card p-reveal"><div className="p-cardHead"><h3>Para mirar</h3></div><ul className="p-lle-tips">{tips.map(tip=>tip.kind==='losing'
        ?<li key={tip.kind}><b translate="no">{tip.name}</b> <span>{`gastó ${money(tip.spend)} y las ventas que vimos llegar dejaron ${money(tip.profit)}.`}</span> <button type="button" className="p-linkBtn" onClick={()=>onNavigate('publicidad:ganancia')}>Ver la campaña</button></li>
        :tip.kind==='unnamed'?<li key={tip.kind}><span>{`${count(tip.orders)} ventas de tus anuncios no dicen de qué campaña vinieron. Poneles la marca a tus anuncios y lo vas a saber en las próximas.`}</span> <button type="button" className="p-linkBtn" onClick={()=>onNavigate('publicidad:utm')}>Revisar mis anuncios</button></li>
        :tip.kind==='free'?<li key={tip.kind}><b>{tip.name}</b> <span>{`te dejó ${money(tip.profit)} en ${count(tip.orders)} ventas, sin gastar en anuncios.`}</span></li>
        :<li key={tip.kind}><span>{`De ${count(tip.orders)} ventas no sabemos por dónde llegaron. Revisá que tus anuncios y links lleven la marca que nos lo dice.`}</span> <button type="button" className="p-linkBtn" onClick={()=>onNavigate('publicidad:utm')}>Revisar mis anuncios</button></li>)}</ul></div>}
    </div>
  </>;
}

function Sales({report,money}:{report:ArrivalReport;money:Money}) {
  const [filter,setFilter]=useState('');
  const [shown,setShown]=useState(PAGE);
  const sales=report.sales.filter(sale=>!filter||sale.arrival.key===filter);
  const when=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(iso));
  return <div className="p-card p-reveal">
    <div className="p-cardHead p-lle-head"><div><h3>Cada venta y por dónde llegó</h3>{report.total>MAX_SALES&&<span className="p-sub">{`Mostramos las últimas ${count(MAX_SALES)}. Elegí un período más corto para ver las anteriores.`}</span>}</div>
      <div className="p-input p-lle-filter"><RpSelect aria-label="Por dónde llegó" value={filter} onChange={event=>{setFilter(event.target.value);setShown(PAGE);}}><option value="">Todas</option>{ARRIVAL_KEYS.filter(key=>report.rows.some(row=>row.key===key&&row.orders>0)).map(key=><option key={key} value={key}>{ARRIVAL_INFO[key].label}</option>)}</RpSelect></div></div>
    {!sales.length?<div className="p-empty">No hay ventas para mostrar.</div>:<ul className="p-lle-sales">{sales.slice(0,shown).map(sale=><li key={`${sale.provider}:${sale.id}`}>
      <div><b className="p-mono">#{sale.number||sale.id}</b><small className="p-sub">{when(sale.at)}</small></div>
      <div className="p-lle-by"><b><i className="p-lle-dot" style={{background:ARRIVAL_INFO[sale.arrival.key].color}}/><span>{sale.arrival.label}</span></b>{(sale.arrival.ad||sale.arrival.campaign)&&<small className="p-sub" translate="no">{[sale.arrival.ad,sale.arrival.campaign].filter(Boolean).join(' · ')}</small>}</div>
      <div className="p-lle-end"><b className="p-mono">{money(sale.total)}</b><small className={sale.profit<0?'p-neg':'p-pos'}>{sale.costsMissing?`Te dejó ${money(sale.profit)}, falta un costo`:`Te dejó ${money(sale.profit)}`}</small></div>
    </li>)}</ul>}
    {sales.length>shown&&<button type="button" className="p-btn p-small p-lle-more" onClick={()=>setShown(value=>value+PAGE)}>Ver más ventas</button>}
  </div>;
}

export default function SaleOrigin({query,period,money,canManage,onNavigate}:{query:string;period:string;money:Money;canManage:boolean;onNavigate:(section:string)=>void}) {
  const [tab,setTab]=useState<Tab>('vende');
  const [loaded,setLoaded]=useState<{query:string;report:ArrivalReport|null}|null>(null);
  const load=useCallback((signal?:AbortSignal)=>fetch(`/api/insights/arrivals?${query}`,{cache:'no-store',signal}).then(async response=>{if(!response.ok)throw new Error();setLoaded({query,report:await response.json() as ArrivalReport});}).catch(()=>{if(!signal?.aborted)setLoaded({query,report:null});}),[query]);
  useEffect(()=>{const controller=new AbortController();void load(controller.signal);return ()=>controller.abort();},[load]);
  const current=loaded?.query===query?loaded:null;
  return <>
    <div style={{marginBottom:18}}><div className="p-tabs" role="tablist" aria-label="Qué ver" style={{display:'inline-flex'}}>{TABS.map(([key,label])=><button key={key} type="button" role="tab" aria-selected={tab===key} className={tab===key?'p-on':''} onClick={()=>setTab(key)}>{label}</button>)}</div></div>
    {tab==='clientes'?<CustomerOrigin money={money} canManage={canManage} onNavigate={onNavigate}/>:<>
      <div className="p-head"><div><div className="p-eyebrow">CLIENTES · {period}</div><h1>Por dónde llegaron</h1><p>Qué te trajo cada venta y cuánta plata te dejó, contado desde tu tienda y no desde lo que dice cada plataforma.</p></div></div>
      {!current?<div className="p-empty">Buscando por dónde llegó cada venta…</div>
      :!current.report?<div className="p-notice p-warning" role="alert"><div><b>No pudimos buscar por dónde llegaron tus ventas</b><p>Probá de nuevo en un momento.</p></div><button type="button" className="p-btn p-small" onClick={()=>{setLoaded(null);void load();}}>Reintentar</button></div>
      :tab==='vende'?<Sells key={query} report={current.report} query={query} money={money} onNavigate={onNavigate}/>
      :<Sales key={query} report={current.report} money={money}/>}
    </>}
  </>;
}
