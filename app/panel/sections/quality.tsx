'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { DataQuality, Dashboard, useMoney, ProductAnalyticsRow, RpRing } from '../shared';
import type { ProductCostRow } from '../../../components/product-costs';
import { AdGapAlert, useAdGaps } from '../../../components/panel/ad-gap-warning';
import CardTable from '../../../components/panel/card-table';
import { confirmDialog } from '../../../components/panel/rp-confirm';
import { openTaxGuide, announceTaxChange, pctShort, postTaxAction, TaxActions, useTaxExample } from '../../../components/panel/tax-notice';
import { olderGroups, qualityIssues, splitByPeriod, staleCosts, type PendingKind, type PendingOrder, type QualityIssue, type SourceCheck } from '../../../lib/data-quality';
import { argentinaDay } from '../../../lib/local-date';
import { orderDetailsHref } from '../../../lib/order-review-links';
import { salesChannelLabel } from '../../../lib/sales-channels';
import '../area-acciones.css';
import '../area-calidad.css';

type Extras={orders:PendingOrder[];sources:SourceCheck[]};
const number=(value:number)=>value.toLocaleString('es-AR');
const shortDay=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',year:'numeric',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(iso)).replace(/ de /g,' ');
const time=(iso:string)=>new Intl.DateTimeFormat('es-AR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(iso));
const lastUpdate=(iso:string)=>argentinaDay(iso)===argentinaDay(new Date().toISOString())?`Actualizada hoy a las ${time(iso)}`:`Actualizada el ${shortDay(iso)}`;

// Lo pendiente que ya trae el tablero: se usa si no se pudieron revisar los 12 meses (o el período es más viejo).
function fromDashboard(quality:DataQuality):PendingOrder[] {
  const order=(row:{provider?:string;externalOrderId:string;date:string;total:number;currency:string},kinds:PendingKind[],orderNumber:string|null=null):PendingOrder=>({provider:row.provider||'',externalOrderId:row.externalOrderId,orderNumber,date:row.date,total:row.total,currency:row.currency,kinds,calculated:false,atRisk:0});
  return [...quality.incompleteOrders.map(row=>order(row,row.missing.filter(key=>key!=='taxes') as PendingKind[],row.orderNumber)).filter(row=>row.kinds.length),
    ...(quality.postSale?.orders||[]).filter(row=>row.loss===null&&row.state!=='Reclamo abierto').map(row=>order(row,[row.provider==='mercadolibre'?'refund':'store_refund']))];
}
const keyOf=(order:PendingOrder)=>`${order.provider}:${order.externalOrderId}`;
const hrefOf=(order:PendingOrder)=>orderDetailsHref(order,order.provider==='mercadolibre'&&order.kinds.some(kind=>kind==='refund'||kind==='claim'));

const SHOWN=8;
function OrderLinks({orders}:{orders:PendingOrder[]}) {
  const money=useMoney(),[all,setAll]=useState(false),shown=all?orders:orders.slice(0,SHOWN);
  return <ul className="p-dq-orders">{shown.map(order=><li key={keyOf(order)}><a href={hrefOf(order)}><b translate="no">#{order.orderNumber||order.externalOrderId}</b><span className="p-sub">{shortDay(order.date)} · {salesChannelLabel(order.provider)}</span><span className="p-mono">{money(order.total,order.currency)}</span><ArrowRight className="p-i" aria-hidden="true"/></a></li>)}
    {orders.length>shown.length&&<li><button type="button" className="p-btn p-small" onClick={()=>setAll(true)}>Ver las {number(orders.length)}</button></li>}</ul>;
}

function IssueRow({issue,sees,canReviewCosts,onNavigate,onSameCosts}:{issue:QualityIssue;sees:(section:string)=>boolean;canReviewCosts:boolean;onNavigate:(section:string)=>void;onSameCosts:()=>Promise<void>}) {
  const money=useMoney(),[busy,setBusy]=useState(false);
  const orders=issue.orders||[],action=issue.action&&sees(issue.action.section)?issue.action:null;
  return <li className={`p-act-row p-dq-row p-act-${issue.tone}`}>
    <div className="p-act-body"><b className="p-act-title">{issue.title}</b><p>{issue.detail}</p></div>
    {issue.amount&&<div className="p-act-money"><b className="p-mono">{money(issue.amount.value)}</b><small>{issue.amount.label}</small></div>}
    <div className="p-dq-foot">
      {issue.special==='taxes'&&(sees('configuracion')?<TaxActions money={money}/>:<span className="p-sub">Pedile a quien administra la tienda que los confirme.</span>)}
      {issue.special==='stale'&&sees('costos')&&<><button type="button" className="p-btn p-small" onClick={()=>onNavigate('costos:viejos')}>Revisar esos costos <ArrowRight className="p-i" aria-hidden="true"/></button>
        {canReviewCosts&&<button type="button" className="p-btn p-small" disabled={busy} onClick={()=>{setBusy(true);void onSameCosts().finally(()=>setBusy(false));}}>{busy?'Guardando…':'Siguen igual'}</button>}</>}
      {action&&<button type="button" className={`p-btn p-small${issue.tone==='r'||issue.id==='products'?' p-primary':''}`} onClick={()=>onNavigate(action.section)}>{action.label} <ArrowRight className="p-i" aria-hidden="true"/></button>}
      {orders.length===1&&<a className="p-btn p-small" href={hrefOf(orders[0])}>Abrir la venta <ArrowRight className="p-i" aria-hidden="true"/></a>}
      {orders.length>1&&<details className="p-dq-more"><summary>Ver las {number(orders.length)} ventas <ChevronDown className="p-i" aria-hidden="true"/></summary><OrderLinks orders={orders}/></details>}
    </div>
  </li>;
}

// Una línea por costo: cuántas ventas tienen el dato real, cuántas uno estimado y a cuántas les falta.
function CoverageRow({label,real,estimated=0,missing,note,realText}:{label:string;real:number;estimated?:number;missing:number;note?:React.ReactNode;realText:string}) {
  const total=real+estimated+missing,part=(value:number)=>`${total?value/total*100:0}%`;
  return <li><b>{label}</b><div>{real<total&&<span className="p-dq-bar" aria-hidden="true">{([['real',real],['est',estimated],['miss',missing]] as const).map(([kind,value])=>value>0&&<i key={kind} className={`p-dq-${kind}`} style={{width:part(value)}}/>)}</span>}
    <span className="p-dq-legend">{(real>0||total===0)&&<span><i className="p-dq-real"/>{number(real)} {realText}</span>}{estimated>0&&<span><i className="p-dq-est"/>{number(estimated)} {estimated===1?'estimada':'estimadas'}</span>}{missing>0&&<span><i className="p-dq-miss"/>{number(missing)} sin el dato</span>}</span>
    {note&&<small className="p-sub">{note}</small>}</div></li>;
}

export function DataQualitySection({dashboard,period,products,costRows,sees,canReviewCosts,onCostsChanged,onNavigate}:{dashboard:Dashboard|null;period:string;products:ProductAnalyticsRow[];costRows:ProductCostRow[];sees:(section:string)=>boolean;canReviewCosts:boolean;onCostsChanged:()=>Promise<unknown>;onNavigate:(section:string)=>void}) {
  const money=useMoney(),[taxRate]=useTaxExample(),quality=dashboard?.quality;
  const [extras,setExtras]=useState<Extras|'failed'|null>(null),[message,setMessage]=useState('');
  const seesAds=sees('publicidad'),{gaps,reload:reloadGaps}=useAdGaps(seesAds);
  // Se vuelve a preguntar cuando cambia lo que está completo (se cargó un costo, entró una venta).
  const version=quality?`${quality.totalOrders}-${quality.completeOrders}-${quality.postSale?.refundPending||0}-${quality.postSale?.openClaims||0}`:'';
  useEffect(()=>{
    if(!version)return;
    const controller=new AbortController();
    fetch('/api/data-quality',{cache:'no-store',signal:controller.signal}).then(response=>response.ok?response.json():null).catch(()=>null).then((data:Extras|null)=>{if(!controller.signal.aborted)setExtras(current=>data?.orders&&data.sources?data:current&&current!=='failed'?current:'failed');});
    return ()=>controller.abort();
  },[version]);
  const stale=useMemo(()=>staleCosts(costRows,products),[costRows,products]);
  if (!dashboard||!quality) return <div className="p-empty">Analizando la calidad de tus datos…</div>;

  const checked=extras&&extras!=='failed'?extras:null,known=fromDashboard(quality),listed=new Set((checked?.orders||[]).map(keyOf));
  const {inside,older}=splitByPeriod([...(checked?.orders||[]),...known.filter(order=>!listed.has(keyOf(order)))],dashboard.period,argentinaDay);
  const sources=(checked?.sources||[]).filter(source=>source.kind==='store'||seesAds);
  const chosen:Record<string,boolean>={meta:dashboard.ads.connected,tiktok:Boolean(dashboard.tiktokAds?.selected),google_ads:Boolean(dashboard.googleAds?.selected)};
  const missingAccounts=sources.filter(source=>source.kind==='ads'&&source.state!=='reconnect'&&chosen[source.provider]===false).map(source=>source.name);
  const issues=quality.status==='empty'&&!sources.length?[]:qualityIssues({quality,taxSetup:dashboard.taxSetup,taxRate,orders:inside,sources:sources.filter(source=>!missingAccounts.includes(source.name)),missingAccounts,missingRateDays:seesAds?dashboard.adConversion?.missingDays||0:0,stale:sees('costos')?stale:{...stale,sold:0},money});
  const flagged=gaps?.flagged||[],count=issues.length+(flagged.length?1:0),urgent=issues.some(issue=>issue.tone==='r');
  const ready=extras!==null,empty=quality.status==='empty',groups=olderGroups(older.filter(order=>order.kinds.some(kind=>kind!=='store_refund')));
  const {profit}=dashboard.metrics,drop=issues.reduce((sum,issue)=>sum+issue.impact,0);
  const {products:cost,shipping,commissions}=quality.dimensions,estimated=(shipping.estimated||0)+(commissions.estimated||0);
  const tax=dashboard.taxSetup;
  const post=quality.postSale?.orders||[];

  async function sameCosts() {
    const rows=stale.rows,ok=await confirmDialog({title:rows.length===1?'¿Ese costo sigue igual?':`¿Esos ${rows.length} costos siguen igual?`,message:'Anotamos que los revisaste hoy y te volvemos a avisar en 3 meses. Tus números no cambian.',confirmLabel:'Sí, siguen igual'});
    if(!ok)return;
    setMessage('');
    const response=await fetch('/api/costs/products',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({updates:rows.map(row=>({variantId:row.variant_id,manualCost:row.manual_cost}))})}).catch(()=>null);
    if(!response?.ok){setMessage('No pudimos guardarlo. Probá de nuevo en unos minutos.');return;}
    await onCostsChanged();setMessage('Listo: te volvemos a avisar en 3 meses.');
  }

  return <>
    <div className="p-head"><div><div className="p-eyebrow">CONFIABILIDAD DE TUS NÚMEROS</div><h1>Calidad de <em>datos</em></h1><p>Rentia revisa cada venta, tus costos y tus conexiones, y te dice si podés confiar en la ganancia que ves.</p></div></div>

    <section className="p-card p-reveal p-dq-hero" aria-label="Resumen">
      <RpRing value={empty?0:quality.score} size={104} color={!ready?'#5b7086':urgent?'#ff6678':count?'#f5c451':'#32d583'} label={empty?'—':undefined}/>
      <div className="p-dq-state"><span className={`p-chip ${!ready||empty&&!count?'p-n':urgent?'p-r':count?'p-a':'p-g'}`}>{!ready?'Revisando…':empty&&!count?'Sin ventas':count?count===1?'Falta 1 cosa':`Faltan ${count} cosas`:'✓ Todo en orden'}</span>
        <h3>{empty?'Todavía no hay ventas en este período':!ready?'Estamos revisando tus datos':count?urgent?'Hay algo que cambia tus números':'Tus números son buenos, pero les falta algo':'Podés confiar en estos números'}</h3>
        <p className="p-sub">{empty?'Cuando entre la primera, la revisamos sola.':quality.taxesUnconfirmed&&quality.completeOrders===quality.totalOrders?quality.totalOrders===1?'Tu venta tiene producto, envío y comisión. Falta confirmar los impuestos.':`Tus ${number(quality.totalOrders)} ventas tienen producto, envío y comisión. Falta confirmar los impuestos.`:quality.completeOrders===quality.totalOrders?quality.totalOrders===1?'Tu venta tiene todos sus costos.':`Tus ${number(quality.totalOrders)} ventas tienen todos sus costos.`:`${number(quality.completeOrders)} de ${number(quality.totalOrders)} ventas tienen todos sus costos.`}{!empty&&estimated>0?' Algunos son estimados: mirá abajo cuáles.':''}</p></div>
      {!empty&&<div className="p-dq-profit"><small>Tu ganancia real · {period}</small><b className={`p-mono ${profit<0?'p-neg':'p-pos'}`}>{money(profit)}</b><span className="p-sub">{ready&&drop>=1?<>Con lo que falta podría quedar cerca de <b className="p-mono">{money(profit-drop)}</b></>:'Después de publicidad y gastos fijos'}</span></div>}
    </section>

    {!ready?<div className="p-card p-dq-block"><p className="p-empty" role="status">Revisando tus ventas y conexiones…</p></div>
      :count>0&&<section className="p-card p-reveal p-dq-block" aria-labelledby="p-dq-missing">
        <div className="p-cardHead"><div><h3 id="p-dq-missing">Qué falta</h3><span className="p-sub">Primero lo que más cambia tu ganancia.</span></div></div>
        {issues.length>0&&<ul className="p-act-list">{issues.map(issue=><IssueRow key={issue.id} issue={issue} sees={sees} canReviewCosts={canReviewCosts} onNavigate={onNavigate} onSameCosts={sameCosts}/>)}</ul>}
        {flagged.length>0&&gaps&&<div className="p-dq-gap"><AdGapAlert missing={flagged} revenue={gaps.months?.find(row=>row.month===flagged[flagged.length-1])?.revenue||0} gaps={gaps} money={money} onChanged={reloadGaps}/></div>}
      </section>}
    {message&&<div className="p-note" role="status">{message}</div>}

    {ready&&groups.length>0&&<section className="p-card p-reveal p-dq-block" aria-labelledby="p-dq-older">
      <div className="p-cardHead"><div><h3 id="p-dq-older">De ventas anteriores</h3><span className="p-sub">No cambian este período, pero sí los meses en que se hicieron.</span></div></div>
      <div className="p-dq-older">{groups.map(group=><details key={group.kind} className="p-dq-more"><summary><span><b>{group.title}</b><small className="p-sub">{group.kind==='refund'?'Falta decir qué pasó con el producto':group.kind==='commissions'?'Podés cargar la exacta en la venta':group.kind==='products'?'Se arregla cargando el costo':group.kind==='claim'?'Se cierra en Mercado Libre':'Rentia lo vuelve a pedir solo'}</small></span><ChevronDown className="p-i" aria-hidden="true"/></summary><OrderLinks orders={group.orders}/></details>)}</div>
    </section>}
    {extras==='failed'&&<div className="p-note" role="status">No pudimos revisar tus conexiones ni las ventas anteriores. Probá de nuevo en unos minutos.</div>}

    {!empty&&<section className="p-card p-reveal p-dq-block" aria-labelledby="p-dq-from">
      <div className="p-cardHead"><div><h3 id="p-dq-from">De dónde sale cada costo</h3><span className="p-sub">{period}, venta por venta.</span></div></div>
      <ul className="p-dq-cover">
        <CoverageRow label="Producto" real={cost.complete} missing={cost.missing} realText="con su costo cargado"/>
        <CoverageRow label="Envío" real={shipping.complete-(shipping.estimated||0)} estimated={shipping.estimated} missing={shipping.missing} realText="con el costo real" note={shipping.estimated?'Las estimadas usan el promedio que cargaste en Envíos y comisiones.':null}/>
        <CoverageRow label="Comisión" real={commissions.complete-(commissions.estimated||0)} estimated={commissions.estimated} missing={commissions.missing} realText="con lo que te cobraron" note={commissions.estimated?<>Las estimadas usan el porcentaje que cargaste. Si cobrás con Mercado Pago, <button type="button" className="p-linkBtn" onClick={()=>onNavigate('mercado-pago')}>conectalo</button> y entra la real.</>:null}/>
        {tax&&<li><b>Impuestos</b><div><span className="p-dq-legend"><span><i className={tax.status==='pending'?'p-dq-miss':'p-dq-real'}/>{tax.status==='pending'?'Sin confirmar: hoy no se resta nada':tax.status==='zero'?'Confirmaste que no pagás impuestos por venta':`${pctShort(tax.percent)} por venta`}{tax.status!=='pending'&&sees('configuracion')&&<> · <button type="button" className="p-linkBtn" onClick={()=>tax.status==='zero'?void postTaxAction({action:'reset'}).then(result=>{if(result.ok)announceTaxChange(0);else setMessage(result.message);}):openTaxGuide(money)}>Cambiar</button></>}</span></span></div></li>}
      </ul>
    </section>}

    {sources.length>0&&<section className="p-card p-reveal p-dq-block" aria-labelledby="p-dq-sources">
      <div className="p-cardHead"><div><h3 id="p-dq-sources">Tus conexiones</h3><span className="p-sub">De acá llegan tus ventas y tu publicidad.</span></div></div>
      <ul className="p-dq-sources">{sources.map(source=>{const ok=source.state==='ok'&&!missingAccounts.includes(source.name);return <li key={source.provider}><i className={ok?'p-dq-real':source.state==='importing'?'p-dq-est':'p-dq-late'} aria-hidden="true"/><span><b translate="no">{source.name}</b><small className="p-sub">{source.state==='reconnect'?'Hay que volver a conectarla':missingAccounts.includes(source.name)?'Falta elegir la cuenta':source.lastAt?lastUpdate(source.lastAt):'Trayendo los primeros datos'}</small></span></li>;})}</ul>
    </section>}

    {post.length>0&&<details className="p-card p-dq-block p-dq-fold"><summary><span><b>Reclamos y reembolsos del período ({post.length})</b><small className="p-sub">Lo que perdiste se descuenta aparte, no como venta</small></span><ChevronDown className="p-i" aria-hidden="true"/></summary>
      <CardTable><table><tbody>{post.map(order=><tr key={`${order.provider}:${order.externalOrderId}`}><td><a href={orderDetailsHref(order)}><b translate="no">#{order.externalOrderId}</b></a></td><td><span className={`p-chip p-pg-postChip ${order.tone||'p-a'}`}>{order.state}{order.loss?<> · pérdida {money(order.loss,order.currency)}</>:null}</span></td><td className="p-sub">{order.refundAmount===null?'Importe de reembolso no informado':`Reembolsado: ${money(order.refundAmount,order.currency)}`}</td><td className="p-r"><a className="p-btn p-small" href={orderDetailsHref(order,order.provider==='mercadolibre')}>Abrir la venta</a></td></tr>)}</tbody></table></CardTable>
    </details>}

    <details className="p-card p-dq-block p-dq-fold"><summary><span><b>Cómo lo calculamos</b><small className="p-sub">Primero lo real, después tus promedios, y si falta algo te avisamos</small></span><ChevronDown className="p-i" aria-hidden="true"/></summary>
      <ul className="p-dq-how"><li><Check className="p-i" aria-hidden="true"/><span><b>Lo real primero.</b> Usamos el envío y la comisión que informan tu tienda, Mercado Libre y Mercado Pago.</span></li><li><Check className="p-i" aria-hidden="true"/><span><b>Después, lo que cargaste.</b> Si no llegó el dato real, usamos tu promedio o tu porcentaje y lo marcamos como estimado.</span></li><li><Check className="p-i" aria-hidden="true"/><span><b>Si falta, no inventamos.</b> Te mostramos la venta y cuánto podría bajar tu ganancia, según lo que pesa ese costo en tus otras ventas.</span></li></ul>
    </details>
  </>;
}
