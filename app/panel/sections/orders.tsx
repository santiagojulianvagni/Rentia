'use client';

import { orderReturnNeedsReview, orderCounting, salesChannelLabel } from '../../../lib/sales-channels';
import { orderPaymentLabel } from '../../../lib/order-status';
import { fileNameIn, panelLanguage, sayIn } from '../../../lib/download-language';
import { xlsxBook } from '../../../lib/xlsx-file';
import { orderBook, type ExportOrder } from '../../../lib/order-book';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Search, Download, Info, TriangleAlert, X } from 'lucide-react';
import OrderPagination, { orderPageWindow } from '../../../components/order-pagination';
import OrderDetail, { paymentTone } from '../../../components/panel/order-detail';
import RpSelect from '../../../components/panel/rp-select';
import { OrderRow, Dashboard, CustomDateRange, AccessContext, ProfitContext, useMoney, useMoneyUnit, analyticsQuery, date, EmptyData } from '../shared';
import { ORDER_SORTS, ORDER_SORT_LABELS, ORDER_VIEW_LABELS, adShare, adsAside, adsForAll, canSplitByAd, dayAdsNote, packAdDays, rangeAround, type AdContext, type AdDays, type AdSpendByChannel, type ListTotals, type OrderSort, type OrderSplit, type OrderView, type ViewCounts } from '../../../lib/order-list';
import { refundView } from '../../../lib/refund-display';
import { PgTip } from '../../../components/panel/ad-breakeven';
import '../area-publicidad.css';
import { paymentMethodLabel } from '../../../lib/payment-methods';
import { itemNames, unitsLabel } from '../../../lib/plain-labels';
import '../area-cuenta.css';
import { orderSummary, orderDataFlag, orderAccount } from '../../../lib/order-row-view';
import { roundMinus, roundTotals } from '../../../lib/rounding';
import { argentinaDay } from '../../../lib/local-date';
import '../area-aj-ordenes.css';

type Reply={orders:OrderRow[];pagination:{total:number;page:number};counts:ViewCounts;channels:string[];arrivals:AdSpendByChannel;carriers:AdDays;renewals?:{orders:number;revenue:number};totals:ListTotals|null;elsewhere:{total:number;first:string;last:string}|null};
type Loaded=Omit<Reply,'orders'|'pagination'>;
const NOTHING:Loaded={counts:{todas:0,cobradas:0,pendientes:0,anuladas:0,devueltas:0},channels:[],arrivals:{meta:0,google:0,tiktok:0,mercadolibre:0},carriers:{stores:{},meli:{}},totals:null,elsewhere:null};
const SPLITS:Array<[OrderSplit,string]>=[['dia','Según el día'],['igual','Igual para todas'],['proporcional','Según el precio'],['anuncio','Solo a las que llegaron por un anuncio']];
const LOGOS:Record<string,string>={mercadolibre:'/brands/mercado-libre-icon.png',shopify:'/brands/shopify.svg',tiendanube:'/brands/tiendanube-icon.png'};
const orderKey=(order:OrderRow)=>`${order.provider}:${order.external_order_id}`;
const dayName=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',year:'numeric',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(iso));

export function OrdersSection({orders:recentOrders,days,range,refreshKey,period,storeName='',syncing,onSync,onRefresh,onRange,expandedOrder,setExpandedOrder}:{orders:OrderRow[];days:number;range:CustomDateRange|null;refreshKey:Dashboard|null;period:string;storeName?:string;syncing:boolean;onSync:()=>void;onRefresh:()=>Promise<unknown>;onRange:(range:CustomDateRange)=>void;expandedOrder:string|null;setExpandedOrder:(value:string|null)=>void}) {
  const canManage=useContext(AccessContext),profit=useContext(ProfitContext),money=useMoney(),moneyUnit=useMoneyUnit();
  const [query,setQuery]=useState(''),[page,setPage]=useState(1);
  const [view,setView]=useState<OrderView>('todas'),[channel,setChannel]=useState(''),[sort,setSort]=useState<OrderSort>('recientes'),[split,setSplit]=useState<OrderSplit>('dia');
  const [orders,setOrders]=useState<OrderRow[]>([]),[info,setInfo]=useState<Loaded>(NOTHING),[total,setTotal]=useState(0);
  const [loading,setLoading]=useState(true),[updating,setUpdating]=useState(false),[loadError,setLoadError]=useState(''),[reload,setReload]=useState(0);
  const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
  const loadedRef=useRef(false),requestKeyRef=useRef(''),scrolledToReview=useRef(false),tableStart=useRef<HTMLDivElement>(null);
  // Un link a una venta (desde Calidad de datos, un aviso…) la busca y la abre.
  useEffect(()=>{const params=new URLSearchParams(window.location.search),id=params.get('order'),provider=params.get('provider')||'';if(id)queueMicrotask(()=>{setQuery(id);if(/^[a-z_]+$/.test(provider))setExpandedOrder(`${provider}:${id}`);});},[setExpandedOrder]);
  useEffect(()=>{
    if(loading||scrolledToReview.current||!window.location.hash.startsWith('#meli-review-'))return;
    const target=document.getElementById(window.location.hash.slice(1));
    if(!target)return;
    const frame=requestAnimationFrame(()=>{target.scrollIntoView({block:'start'});scrolledToReview.current=true;});
    return()=>cancelAnimationFrame(frame);
  },[loading,orders,expandedOrder]);

  // La publicidad del período es la misma de las tarjetas del Dashboard: total y lo que se gastó en cada plataforma.
  const metrics=refreshKey?.metrics,adTotal=metrics?.totalAdSpend??0;
  const spend=useMemo<AdSpendByChannel>(()=>({meta:metrics?.metaAdSpend||0,google:metrics?.googleAdSpendStore||0,tiktok:metrics?.tiktokAdSpendStore||0,mercadolibre:metrics?.meliAdsComparable?metrics.meliAdSpend||0:0}),[metrics]);
  const byAd=canSplitByAd({spend,arrivals:info.arrivals}),mode:OrderSplit=split==='anuncio'&&!byAd?'dia':split;
  // Lo gastado cada día es lo mismo que resta el gráfico del Dashboard; lo de Mercado Ads va aparte.
  const daySpend=useMemo<AdDays>(()=>{
    const days:AdDays={stores:{},meli:{}};
    if(metrics?.meliAdsComparable)for(const row of refreshKey?.meliAds?.daily||[])if(row.spend>0)days.meli[row.date]=(days.meli[row.date]||0)+row.spend;
    for(const point of refreshKey?.timeline||[]){const rest=(point.adsDeducted||0)-(days.meli[point.date]||0);if(rest>0.005)days.stores[point.date]=rest;}
    return days;
  },[refreshKey,metrics]);
  const ads:AdContext={mode,total:adTotal,orders:Math.max(0,(metrics?.orders??0)-(info.renewals?.orders??0)),revenue:Math.max(0,(metrics?.revenue??0)-(info.renewals?.revenue??0)),spend,arrivals:info.arrivals,days:{spend:daySpend,carriers:info.carriers}};
  const aside=adsAside(ads),filtered=Boolean(query.trim()||channel||view!=='todas');
  const filterParams=new URLSearchParams({q:query.trim(),view,channel,sort,split:mode,ads:[adTotal,spend.meta,spend.google,spend.tiktok,spend.mercadolibre].map(value=>value.toFixed(2)).join(','),...(mode==='dia'?{adays:packAdDays(daySpend)}:{})}).toString();
  // El reparto solo cambia qué ventas vienen si se filtra o se ordena por ganancia.
  const listKey=filtered||sort.startsWith('ganancia')?filterParams:sort;
  const base=analyticsQuery(days,range);
  const latest=useRef('');
  useEffect(()=>{latest.current=`${base}&${filterParams}`;},[base,filterParams]);

  // La actualización automática del panel (cada 30 s) recarga la lista en silencio: las órdenes visibles no se borran.
  // Buscar, filtrar o cambiar de página atenúa la tabla mientras carga.
  useEffect(()=>{
    const requestKey=JSON.stringify([listKey,page,base,reload]);
    const background=loadedRef.current&&requestKeyRef.current===requestKey;
    requestKeyRef.current=requestKey;
    if(!background){setLoadError('');if(loadedRef.current)setUpdating(true);else setLoading(true);}
    const controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      try {
        const response=await fetch(`/api/orders?${latest.current}&page=${page}`,{signal:controller.signal});
        if(!response.ok)throw new Error('orders_unavailable');
        const {orders:rows,pagination,...rest}=await response.json() as Reply;
        if(!controller.signal.aborted){loadedRef.current=true;setLoadError('');setOrders(rows);setInfo(rest);setTotal(pagination.total);if(pagination.page!==page)setPage(pagination.page);}
      }catch{if(!controller.signal.aborted&&!background)setLoadError('No pudimos cargar las órdenes.');}
      finally{if(!controller.signal.aborted){setLoading(false);setUpdating(false);}}
    },background?0:250);
    return()=>{controller.abort();window.clearTimeout(timer);};
  },[listKey,page,base,refreshKey,reload]);
  const refreshOrders=async()=>{setReload(value=>value+1);await onRefresh();};
  useEffect(()=>{
    if(!expandedOrder)return;
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setExpandedOrder(null);};
    window.addEventListener('keydown',close);
    return()=>window.removeEventListener('keydown',close);
  },[expandedOrder,setExpandedOrder]);
  // Al cambiar la búsqueda, el filtro o el período se vuelve a la primera página (ajuste durante el render).
  const pageKey=[query,view,channel,sort,period].join('|'),[pageFilter,setPageFilter]=useState(pageKey);
  if(pageFilter!==pageKey){setPageFilter(pageKey);setPage(1);}
  const {current,pages}=orderPageWindow(total,page);
  function changePage(next:number,fromBottom=false) {
    setPage(next);setExpandedOrder(null);
    if(fromBottom)tableStart.current?.scrollIntoView({block:'start'});
  }
  const clearFilters=()=>{setQuery('');setView('todas');setChannel('');};

  async function exportOrders() {
    setExporting(true);setExportError('');
    try {
      const response=await fetch(`/api/orders/export?${latest.current}`);
      if(!response.ok)throw new Error('export_unavailable');
      const rows=(await response.text()).split('\n').filter(Boolean).map(line=>JSON.parse(line) as ExportOrder),language=panelLanguage(),say=await sayIn(language);
      const book=orderBook(rows,{store:storeName,period,filter:[say(ORDER_VIEW_LABELS[view]),channel?say(salesChannelLabel(channel)):''].filter(Boolean).join(' · '),query:query.trim(),split:SPLITS.find(([value])=>value===mode)![1],aside:filtered?0:aside.spend},say);
      const url=URL.createObjectURL(new Blob([xlsxBook(book)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
      link.href=url;link.download=fileNameIn('rentia-ordenes.xlsx',language,say);document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setExportError('No pudimos armar el Excel. Probá de nuevo.');}
    finally{setExporting(false);}
  }

  const openOrder=expandedOrder?orders.find(order=>orderKey(order)===expandedOrder)||null:null;
  const adsFor=(order:OrderRow)=>metrics&&orderCounting(order)==='counted'?adShare(ads,order):null;
  // Arriba, la cuenta en tres cajitas: antes de publicidad − publicidad = te quedó (y cuánto da por venta). Sin filtro es
  // la del período; con filtro o búsqueda, la de las ventas que se están viendo.
  const totals=filtered?info.totals:null;
  const summary=filtered?totals&&orderSummary({profitBeforeAds:totals.before,adSpend:totals.ads,orders:totals.sales}):metrics?orderSummary({profitBeforeAds:metrics.profitBeforeAds,adSpend:adTotal,orders:metrics.orders}):null;
  const tiles=summary&&roundTotals(summary.before,summary.ads,moneyUnit()),tilesEach=summary&&roundMinus(summary.beforeEach,summary.adsEach,moneyUnit());
  const [splitHelp,setSplitHelp]=useState(false);
  const meliAdsOn=spend.mercadolibre>0;
  const splitHelpRef=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    if(!splitHelp)return;
    const outside=(event:PointerEvent)=>{if(!splitHelpRef.current?.contains(event.target as Node))setSplitHelp(false);};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setSplitHelp(false);};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[splitHelp]);
  const refundResult=(order:OrderRow)=>{const shown=refundView(order);return shown.loss===null?<span className="p-chip p-a">Por revisar</span>:shown.loss===0?<span className="p-sub">{money(0,order.currency)}</span>:<span className="p-neg">{money(-shown.loss,order.currency)}</span>;};

  // Los tipos que no tienen ninguna orden no se ofrecen. «Perdieron plata» y «Les falta un dato» no llevan número: hay
  // que hacer la cuenta de cada venta para saberlo.
  const {counts,elsewhere}=info;
  const views=(['todas','cobradas','pierden','falta','pendientes','anuladas','devueltas'] as const).filter(value=>profit||value!=='pierden'&&value!=='falta').filter(value=>value===view||value==='todas'||value==='cobradas'||value==='pierden'||value==='falta'||counts[value]>0);
  const countOf=(value:OrderView)=>value==='pierden'||value==='falta'?view===value&&!updating?total:null:counts[value];
  const jump=elsewhere?rangeAround(argentinaDay(elsewhere.first),argentinaDay(elsewhere.last),argentinaDay(new Date().toISOString())):null;
  const empty=()=>{
    if(elsewhere&&jump)return <><b>{`En este período no hay nada con “${query.trim()}”.`}</b><p><span>{elsewhere.total===1?'Pero hay 1 orden, del':`Pero hay ${elsewhere.total.toLocaleString('es-AR')} en otras fechas. La última es del`}</span> <span>{dayName(elsewhere.last)}</span></p><button type="button" className="p-btn p-small p-primary" onClick={()=>onRange(jump)}>{elsewhere.total===1?'Cambiar el período y verla':'Cambiar el período y verlas'}</button></>;
    if(query.trim()&&!counts.todas)return <><b>{`No encontramos órdenes con “${query.trim()}”.`}</b><p>Probá con el número de la orden, el nombre del producto o el medio de pago.</p><button type="button" className="p-btn p-small" onClick={clearFilters}>Borrar la búsqueda</button></>;
    return <><b>{view==='pierden'?'Ninguna de estas ventas perdió plata.':view==='falta'?'A ninguna de estas ventas le falta un dato.':'No hay órdenes con este filtro.'}</b><button type="button" className="p-btn p-small" onClick={clearFilters}>Ver todas</button></>;
  };

  return <>
    <div className="p-head"><div><div className="p-eyebrow">ÓRDENES</div><h1>Tus ventas, una por una</h1><p>{profit?'Cuánto te dejó cada una. Tocá una venta para ver la cuenta.':'Tocá una venta para ver qué se llevó y cómo pagó.'}</p></div><div className="p-actions">{canManage&&<button type="button" className={`p-btn ${syncing?'p-spin':''}`} onClick={onSync} disabled={syncing}><RefreshCw className="p-i" aria-hidden="true"/><span>{syncing?'Actualizando…':'Actualizar'}</span></button>}{profit&&<button type="button" className="p-btn" onClick={()=>void exportOrders()} disabled={exporting||loading||Boolean(loadError)||!total}><Download className="p-i" aria-hidden="true"/><span>{exporting?'Armando el Excel…':'Descargar Excel'}</span></button>}</div></div>
    {exportError&&<p className="p-warnLine" role="alert">{exportError}</p>}
    {(total>0||filtered||recentOrders.length||loading||loadError)?<>
      <div className="p-od-tools">
        <label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Número, producto o pago" aria-label="Buscar una orden por número, producto o medio de pago"/>{query&&<button type="button" className="p-od-clear" onClick={()=>setQuery('')} aria-label="Borrar la búsqueda"><X aria-hidden="true"/></button>}</label>
        {(info.channels.length>1||channel)&&<span className="p-input p-od-pick"><RpSelect value={channel} onChange={event=>setChannel(event.target.value)} aria-label="Canal"><option value="">Todos los canales</option>{[...new Set([...info.channels,...(channel?[channel]:[])])].map(value=><option key={value} value={value}>{salesChannelLabel(value)}</option>)}</RpSelect></span>}
        <span className="p-input p-od-pick"><RpSelect value={sort} onChange={event=>setSort(event.target.value as OrderSort)} aria-label="Ordenar la lista">{ORDER_SORTS.filter(value=>profit||!value.startsWith('ganancia')).map(value=><option key={value} value={value}>{ORDER_SORT_LABELS[value]}</option>)}</RpSelect></span>
      </div>
      <div className="p-od-views" role="group" aria-label="Qué órdenes ver">{views.map(value=>{const amount=countOf(value);return <button type="button" key={value} className={view===value?'p-on':''} aria-pressed={view===value} onClick={()=>setView(value)}><span>{ORDER_VIEW_LABELS[value]}</span>{amount!==null&&!loading&&<b>{amount.toLocaleString('es-AR')}</b>}</button>;})}</div>
      {!profit?null:summary&&tiles&&tilesEach?<div className={`p-ajord-tiles ${updating?'p-updating':''}`}>
        <div className="p-ajord-tile"><small>Ganancia antes de publicidad</small><b className={summary.before<0?'p-ajord-red':''}>{money(tiles.before)}</b><span><strong>{money(tilesEach.before)}</strong>{` por venta · ${summary.sales.toLocaleString('es-AR')} ${summary.sales===1?'venta cobrada':'ventas cobradas'}`}</span></div>
        <div className="p-ajord-op" aria-hidden="true">−</div>
        <div className="p-ajord-tile"><small>Publicidad</small><b className={summary.ads>0?'p-ajord-red':''}>{money(tiles.minus>0?-tiles.minus:0)}</b><span><strong>{money(tilesEach.minus>0?-tilesEach.minus:0)}</strong> por venta, en promedio</span></div>
        <div className="p-ajord-op" aria-hidden="true">=</div>
        <div className="p-ajord-tile p-ajord-tileFinal"><small>Te quedó</small><b className={tiles.result<0?'p-ajord-red':'p-ajord-cyan'}>{money(tiles.result)}</b><span><strong>{money(tilesEach.result)}</strong> por venta · antes de gastos fijos</span></div>
      </div>:totals&&totals.orders>0&&<div className="p-ajord-tiles p-od-oneTile"><div className="p-ajord-tile">{totals.refunds?<><small>Perdiste en devoluciones</small><b className={totals.refundLoss>0?'p-ajord-red':''}>{money(totals.refundLoss>0?-totals.refundLoss:0)}</b><span>{totals.refundPending===1?'Falta cerrar 1: tocala y contanos qué pasó con el producto.':totals.refundPending?`Faltan cerrar ${totals.refundPending}: tocalas y contanos qué pasó con cada producto.`:'Están todas cerradas.'}</span></>:<><small>{view==='pendientes'?'Todavía sin cobrar':'Ventas que no se concretaron'}</small><b>{money(totals.value)}</b><span>No suman a tus ventas ni a tu ganancia.</span></>}</div></div>}
      {profit&&summary&&adTotal>0&&<div className="p-ajord-bar">
        <span>Publicidad de cada venta:</span>
        <div className="p-ajord-seg" role="group" aria-label="Publicidad de cada venta">{SPLITS.filter(([value])=>value!=='anuncio'||byAd).map(([value,label])=><button type="button" key={value} aria-pressed={mode===value} className={mode===value?'p-on':''} onClick={()=>setSplit(value)}>{label}</button>)}</div>
        <span className="p-ajord-help" ref={splitHelpRef}><button type="button" className={`p-ajord-q ${splitHelp?'p-on':''}`} onClick={()=>setSplitHelp(open=>!open)} aria-label="Qué es esto" aria-expanded={splitHelp}>?</button>{splitHelp&&<span className="p-ajord-pop" role="tooltip">
          <span>Es cómo repartimos lo que gastaste en publicidad entre tus ventas. El total no cambia.</span>
          <span><b>Según el día:</b> <span>lo que gastaste cada día se reparte entre las ventas de ese día que pudieron venir de un anuncio.</span> <span>Quien ya te había comprado no carga nada, salvo que haya vuelto por un anuncio. Tampoco las que llegaron por mail, WhatsApp o redes sin pagar.</span>{meliAdsOn&&<> <span>Lo de Mercado Ads va solo a las ventas de Mercado Libre.</span></>}</span>
          <span><b>Igual para todas:</b>{` cada venta carga ${money(ads.orders?adTotal/ads.orders:0)}.`}</span>
          <span><b>Según el precio:</b> una venta más cara carga más que una barata.</span>
          {byAd&&<span><b>Solo a las que llegaron por un anuncio:</b> {adsForAll({...ads,mode:'anuncio'})>0?'lo de Meta, Google o TikTok va a las ventas que trajo cada uno. Las que no sabemos de dónde vinieron cargan solo lo que no se pudo repartir.':'lo de Meta, Google o TikTok va a las ventas que trajo cada uno. Las que no sabemos de dónde vinieron no cargan nada.'}</span>}
          {Boolean(info.renewals?.orders)&&<span><b>Renovaciones de suscripción:</b> <span>nunca cargan publicidad, porque a ese cliente ya lo habías ganado.</span></span>}
        </span>}</span>
      </div>}
      {profit&&summary&&aside.spend>0&&<p className="p-ajord-aside"><Info className="p-i" aria-hidden="true"/><span><span>{`${filtered?'Además, hubo':'De esa publicidad,'} ${money(aside.spend)} ${filtered?'':'fue '}en ${aside.days===1?'1 día':`${aside.days} días`} sin ventas que pudieran venir de un anuncio.`}</span> <span>{filtered?'Se resta del total del período, no de estas ventas.':'No la carga ninguna venta, pero sí se resta del total.'}</span></span></p>}
      <div ref={tableStart}>{pages>1&&<OrderPagination total={total} page={current} onChange={next=>changePage(next)} position="top"/>}</div>
      {loading?<div className="p-empty" role="status">Cargando órdenes…</div>:loadError?<div className="p-empty" role="alert"><span>{loadError}</span> <button type="button" className="p-btn p-small" onClick={()=>setReload(value=>value+1)}>Reintentar</button></div>:!orders.length?<div className={`p-empty p-od-empty ${updating?'p-updating':''}`} role="status">{empty()}</div>:<div className={`p-tableWrap p-fit p-reveal ${updating?'p-updating':''}`} aria-busy={updating}><table className="p-ajord-table">
        {/* La publicidad ya no tiene columna propia: va como línea gris debajo de la ganancia final. En el celular cada
            fila se ve como una tarjeta (ver area-aj-ordenes.css). */}
        <thead><tr><th>Orden</th><th>Pago</th><th className="p-r">Venta</th>{profit&&<><th className="p-r">Costos</th>
          <th className="p-r"><PgTip label="Antes de publicidad" title="Antes de publicidad">Lo que te deja la venta después de producto, envío, comisiones e impuestos. Todavía no resta la publicidad.</PgTip></th>
          <th className="p-r">Ganancia final</th></>}</tr></thead>
        <tbody>{orders.map(order=>{const key=orderKey(order),counting=orderCounting(order),review=orderReturnNeedsReview(order),unpaid=counting==='unpaid',excluded=unpaid||counting==='not-concreted',flag=excluded||review?null:orderDataFlag(order),logo=LOGOS[order.provider],arrived=order.arrival&&order.arrival.key!=='none'?order.arrival.label:null;return <tr key={key} className={`p-click ${expandedOrder===key?'p-openRow':''}${excluded?' p-ajord-void':''}`} onClick={()=>setExpandedOrder(expandedOrder===key?null:key)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setExpandedOrder(expandedOrder===key?null:key);}}} tabIndex={0} aria-expanded={expandedOrder===key} aria-label={`Ver detalle de la orden ${order.order_number||order.external_order_id}`}>
          <td className="p-ajord-id"><span className="p-chan" title={salesChannelLabel(order.provider)}>{logo?<img src={logo} alt={salesChannelLabel(order.provider)}/>:null}<b>#{order.order_number||order.external_order_id}</b><small className="p-cd-orderDate"><span className="p-cd-dot">· </span>{date(order.source_created_at)}</small></span>{order.items.length>0&&<span className="p-cd-items" title={itemNames(order.items)} translate="no">{itemNames(order.items)}</span>}<small className="p-sub p-cd-itemsMeta">{[unitsLabel(order.items),logo?'':salesChannelLabel(order.provider),order.subscription==='first'?'Suscripción':'',arrived].filter(Boolean).map((label,index)=><span key={index}>{index>0&&' · '}<span>{label}</span></span>)}</small>{flag&&<span className={`p-ajord-flag${flag.tone==='p-r'?' p-ajord-flagR':''}`}><TriangleAlert aria-hidden="true"/><span>{flag.label}</span></span>}</td>
          <td className="p-ajord-payCell"><div className="p-ajord-pay"><span className={`p-chip ${paymentTone(order)}`}>{orderPaymentLabel(order)}</span>{order.payment_method&&<small className="p-sub">{paymentMethodLabel(order.payment_method)}</small>}</div></td>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Venta</span><span className="p-ajord-val">{review?<><s className="p-sub">{money(order.total,order.currency)}</s><small className="p-ajord-sub">no suma a tus ventas</small></>:unpaid?<span className="p-sub">{money(order.total,order.currency)}</span>:excluded?<s className="p-sub">{money(order.total,order.currency)}</s>:money(order.total,order.currency)}</span></td>
          {!profit?null:excluded?<>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Costos</span><span className="p-ajord-val p-sub">–</span></td>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Antes de publicidad</span><span className="p-ajord-val p-sub">–</span></td>
          <td className="p-r p-ajord-final"><span className="p-ajord-lbl">Ganancia final</span><span className="p-ajord-val"><b className="p-ajord-no">No suma</b><small className="p-ajord-sub">{unpaid?'Todavía no se cobró':'La venta no se concretó'}</small></span></td></>:review?<>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Costos</span><span className="p-ajord-val">{order.refund_loss==null?<span className="p-sub">–</span>:order.refund_loss>0?money(-order.refund_loss,order.currency):<span className="p-sub">{money(0,order.currency)}</span>}</span></td>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Antes de publicidad</span><span className="p-ajord-val">{order.refund_loss==null?<span className="p-sub">–</span>:refundResult(order)}</span></td>
          <td className="p-r p-ajord-final"><span className="p-ajord-lbl">Ganancia final</span><span className="p-ajord-val">{refundResult(order)}<small className="p-ajord-sub">{refundView(order).loss===null?'Falta decir qué pasó':refundView(order).label}</small></span></td></>:(share=>{const account=orderAccount(order,share,moneyUnit(order.currency)),{final,costs}=account;return <>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Costos</span><span className="p-ajord-val">{money(costs>0?-costs:0,order.currency)}</span></td>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Antes de publicidad</span><span className={`p-ajord-val ${account.before<0?'p-ajord-red':''}`}>{money(account.before,order.currency)}</span></td>
          <td className="p-r p-ajord-final"><span className="p-ajord-lbl">Ganancia final</span><span className="p-ajord-val">{final===null?<b className="p-sub">—</b>:<b className={final<0?'p-ajord-red':'p-ajord-green'}>{money(final,order.currency)}</b>}{share?<small className="p-ajord-sub">{`${money(-share,order.currency)} de publicidad`}</small>:share===0&&adTotal>0?<small className="p-ajord-sub">sin publicidad</small>:null}</span></td></>;})(adsFor(order))}
        </tr>;})}</tbody>
      </table></div>}
      {pages>1&&<OrderPagination total={total} page={current} onChange={next=>changePage(next,true)} position="bottom"/>}
    </>:<EmptyData syncing={syncing} onSync={onSync}/>}
    {openOrder&&<OrderDetail key={orderKey(openOrder)} order={openOrder} ads={adsFor(openOrder)} split={mode} adsNote={mode==='dia'&&adTotal>0?dayAdsNote(ads,openOrder):''} taxPending={Boolean(refreshKey?.quality?.taxesUnconfirmed)} onClose={()=>setExpandedOrder(null)} onRefresh={refreshOrders}/>}
  </>;
}
