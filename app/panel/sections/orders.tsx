'use client';

import { OrderItemCost, MeliOrderReview, RefundAdjustmentEditor } from '../../../components/order-review';
import { salesChannelLabel, orderReturnNeedsReview, orderCounting } from '../../../lib/sales-channels';
import { orderPaymentLabel } from '../../../lib/order-status';
import { panelLanguage } from '../../../lib/download-language';
import { FormEvent, useContext, useEffect, useRef, useState } from 'react';
import { Receipt, RefreshCw, Search, Download, X, TriangleAlert } from 'lucide-react';
import OrderPagination, { orderPageWindow } from '../../../components/order-pagination';
import { OrderRow, Dashboard, CustomDateRange, AccessContext, useMoney, useMoneyUnit, analyticsQuery, date, parseCost, sourceLabel, EmptyData } from '../shared';
import { orderAdShare, type OrderSplit } from '../../../lib/ad-allocation';
import { refundView } from '../../../lib/refund-display';
import { PgTip } from '../../../components/panel/ad-breakeven';
import '../area-publicidad.css';
import { paymentMethodLabel } from '../../../lib/payment-methods';
import { itemNames, unitsLabel } from '../../../lib/plain-labels';
import '../area-cuenta.css';
import { orderSummary, orderDataFlag, orderAccount } from '../../../lib/order-row-view';
import { roundMinus, roundTotals, roundAccount, roundInto } from '../../../lib/rounding';
import '../area-aj-ordenes.css';

export function OrdersSection({orders:recentOrders,days,range,refreshKey,period,syncing,onSync,onRefresh,expandedOrder,setExpandedOrder}:{orders:OrderRow[];days:number;range:CustomDateRange|null;refreshKey:Dashboard|null;period:string;syncing:boolean;onSync:()=>void;onRefresh:()=>Promise<unknown>;expandedOrder:string|null;setExpandedOrder:(value:string|null)=>void}) {
  const canManage=useContext(AccessContext);
  const money=useMoney();
  const moneyUnit=useMoneyUnit();
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(1);
  const [orders,setOrders]=useState<OrderRow[]>([]);
  const scrolledToReview=useRef(false);
  useEffect(()=>{const params=new URLSearchParams(window.location.search),id=params.get('order'),provider=params.get('provider');if(id)queueMicrotask(()=>{setQuery(id);if(provider==='tiendanube'||provider==='mercadolibre')setExpandedOrder(`${provider}:${id}`);});},[setExpandedOrder]);
  const [total,setTotal]=useState(0);
  const [loading,setLoading]=useState(true);
  const [updating,setUpdating]=useState(false);
  const [loadError,setLoadError]=useState('');
  const [reload,setReload]=useState(0);
  const loadedRef=useRef(false);
  const requestKeyRef=useRef('');
  useEffect(()=>{
    if(loading||scrolledToReview.current||!window.location.hash.startsWith('#meli-review-'))return;
    const target=document.getElementById(window.location.hash.slice(1));
    if(!target)return;
    const frame=requestAnimationFrame(()=>{target.scrollIntoView({block:'start'});scrolledToReview.current=true;});
    return()=>cancelAnimationFrame(frame);
  },[loading,orders,expandedOrder]);
  // La actualización automática del panel (cada 30 s) recarga la lista en silencio: las
  // órdenes visibles no se borran. Buscar o cambiar de página atenúa la tabla mientras carga.
  useEffect(()=>{
    const requestKey=JSON.stringify([query,page,period,days,range,reload]);
    const background=loadedRef.current&&requestKeyRef.current===requestKey;
    requestKeyRef.current=requestKey;
    if(!background){setLoadError('');if(loadedRef.current)setUpdating(true);else setLoading(true);}
    const controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      try {
        const params=new URLSearchParams(analyticsQuery(days,range));params.set('page',String(page));params.set('q',query);
        const response=await fetch(`/api/orders?${params}`,{signal:controller.signal});
        if(!response.ok)throw new Error('orders_unavailable');
        const data=await response.json() as {orders:OrderRow[];pagination:{total:number;page:number}};
        if(!controller.signal.aborted){loadedRef.current=true;setLoadError('');setOrders(data.orders);setTotal(data.pagination.total);if(data.pagination.page!==page)setPage(data.pagination.page);}
      }catch{if(!controller.signal.aborted&&!background)setLoadError('No pudimos cargar las órdenes. No se muestran resultados parciales.');}
      finally{if(!controller.signal.aborted){setLoading(false);setUpdating(false);}}
    },background?0:250);
    return()=>{controller.abort();window.clearTimeout(timer);};
  },[query,page,period,days,range,refreshKey,reload]);
  const refreshOrders=async()=>{setReload(value=>value+1);await onRefresh();};
  useEffect(()=>{
    if(!expandedOrder)return;
    const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setExpandedOrder(null);};
    window.addEventListener('keydown',close);
    return()=>window.removeEventListener('keydown',close);
  },[expandedOrder,setExpandedOrder]);
  const tableStart=useRef<HTMLDivElement>(null);
  // Al cambiar la búsqueda o el período se vuelve a la primera página (ajuste durante el render).
  const [pageFilter,setPageFilter]=useState(`${query}|${period}`);
  if(pageFilter!==`${query}|${period}`){setPageFilter(`${query}|${period}`);setPage(1);}
  const [checkingOrder,setCheckingOrder]=useState<string|null>(null);
  const [commissionCheck,setCommissionCheck]=useState<{orderId:string;message:string}|null>(null);
  async function checkCommission(order:OrderRow) {
    if(!canManage||order.provider!=='tiendanube')return;
    setCheckingOrder(`${order.provider}:${order.external_order_id}`);
    setCommissionCheck(null);
    try {
      const response=await fetch('/api/integrations/tiendanube/commission-diagnostic',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId:order.external_order_id})});
      const result=await response.json() as {outcome?:string;httpStatus?:number;source?:'order_aggregate'|'transactions_endpoint';commission?:number;transactionCount?:number;paidTransactions?:number;chargeTypes?:string[]};
      let message='No pudimos comprobar el costo de esta orden. Intentá nuevamente.';
      if (response.ok) {
        if (result.outcome==='imported') { message=`Tiendanube informó un costo de procesamiento de ${money(result.commission||0,order.currency)}. Rentia ya lo descontó de la ganancia.`; await refreshOrders(); }
        else if (result.outcome==='upstream_error'&&result.httpStatus===403) message='Tiendanube rechazó temporalmente la consulta de cargos de esta orden (403). Rentia volverá a intentarlo automáticamente.';
        else if (result.outcome==='upstream_error'&&result.httpStatus===404) message='Tiendanube no encontró esta orden o todavía no publicó sus transacciones (404). Rentia volverá a comprobarla.';
        else if (result.outcome==='upstream_error') message=`Tiendanube respondió ${result.httpStatus||'con un error'} al consultar la orden con sus transacciones. El cargo no se importó todavía.`;
        else if (result.outcome==='no_charge') message=`Tiendanube respondió correctamente, pero no incluyó un cargo del comercio (${result.transactionCount||0} transacciones, ${result.paidTransactions||0} pagadas${result.chargeTypes?.length?`; tipos: ${result.chargeTypes.join(', ')}`:''}).`;
        else if (result.outcome==='invalid_response') message='Tiendanube respondió, pero no envió una lista válida de transacciones.';
        else if (result.outcome==='network_error') message='No se pudo completar la consulta. Probá nuevamente en unos minutos.';
        else if (result.outcome==='not_paid') message='La orden todavía no figura como pagada o fue cancelada.';
        else if (result.outcome==='not_connected') message='Primero conectá Tiendanube en Integraciones.';
        else if (result.outcome==='order_not_found') message='Esta orden no pertenece a la tienda conectada.';
      }
      setCommissionCheck({orderId:`${order.provider}:${order.external_order_id}`,message});
    } catch { setCommissionCheck({orderId:`${order.provider}:${order.external_order_id}`,message:'No pudimos completar la comprobación. Intentá nuevamente.'}); }
    finally { setCheckingOrder(null); }
  }
  const {current}=orderPageWindow(total,page);
  const visibleOrders=orders;
  function changePage(next:number,fromBottom=false) {
    setPage(next);setExpandedOrder(null);
    if(fromBottom)tableStart.current?.scrollIntoView({block:'start'});
  }
  const exportOrders=()=>{const params=new URLSearchParams(analyticsQuery(days,range));params.set('q',query);params.set('lang',panelLanguage());window.location.href=`/api/orders/export?${params}`;};
  const orderKey=(order:OrderRow)=>`${order.provider}:${order.external_order_id}`;
  const openOrder=expandedOrder?visibleOrders.find(order=>orderKey(order)===expandedOrder)||null:null;
  const orderState=(order:OrderRow)=>{
    const productsMissing=order.items.some(item=>item.cost_source==='sin_costo');
    const commissionMissing=order.commission_source==='Sin costo de pago informado'||order.commission_source==='Mercado Libre · cargo pendiente';
    const claimOpen=order.post_sale?.claims.some(claim=>claim.status==='opened')||false;
    const estimated=order.commission_source.startsWith('Pago Nube · calculada');
    // Devoluciones: nunca en verde (gris sin pérdida, rojo con pérdida, amarillo por revisar).
    return orderReturnNeedsReview(order)?(view=>[view.label,view.tone])(refundView(order)):productsMissing?['Falta costo','p-a']:commissionMissing?['Falta comisión','p-a']:claimOpen?['Reclamo abierto','p-r']:estimated?['Estimada','p-b']:['Completa','p-g'];
  };
  const paymentTone=(order:OrderRow)=>orderReturnNeedsReview(order)?'p-n':['refunded','charged_back'].includes(order.payment_status)?'p-r':order.payment_status==='paid'?'p-g':['pending','authorized','in_process'].includes(order.payment_status)?'p-a':'p-n';
  // Anuladas, canceladas o rechazadas: la venta no se concretó. Pendientes, en proceso o autorizadas:
  // todavía no se cobró. En los dos casos no suma venta, costos ni ganancia (igual que en el resumen).
  const notCounted=(order:OrderRow)=>{const counting=orderCounting(order);return counting==='not-concreted'||counting==='unpaid';};
  const unpaid=(order:OrderRow)=>orderCounting(order)==='unpaid';
  // Publicidad por venta: la del período (todas las plataformas) repartida entre las ventas cobradas. Es un
  // promedio: las órdenes no traen el anuncio que las generó.
  const [split,setSplit]=useState<OrderSplit>('igual');
  const periodMetrics=refreshKey?.metrics,adTotal=periodMetrics?.totalAdSpend??0,paidOrders=periodMetrics?.orders??0,paidRevenue=periodMetrics?.revenue??0;
  const adsFor=(order:OrderRow)=>periodMetrics&&orderCounting(order)==='counted'?orderAdShare(split,adTotal,paidOrders,paidRevenue,Number(order.total||0)):null;
  // Arriba, la cuenta en tres cajitas: antes de publicidad − publicidad = te quedó (y cuánto da por venta).
  const summary=periodMetrics?orderSummary({profitBeforeAds:periodMetrics.profitBeforeAds,adSpend:adTotal,orders:paidOrders}):null;
  const tiles=summary&&roundTotals(summary.before,summary.ads,moneyUnit()),tilesEach=summary&&roundMinus(summary.beforeEach,summary.adsEach,moneyUnit());
  // El "?" del control de reparto: se cierra al tocar afuera o con Escape.
  const [splitHelp,setSplitHelp]=useState(false);
  const splitHelpRef=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    if(!splitHelp)return;
    const outside=(event:PointerEvent)=>{if(!splitHelpRef.current?.contains(event.target as Node))setSplitHelp(false);};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setSplitHelp(false);};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[splitHelp]);
  const refundResult=(order:OrderRow)=>{const view=refundView(order);return view.loss===null?<span className="p-chip p-a">En revisión</span>:view.loss===0?<span className="p-sub">{money(0,order.currency)}</span>:<span className="p-neg">{money(-view.loss,order.currency)}</span>;};
  return <>
    <div className="p-head"><div><div className="p-eyebrow">DATOS REALES</div><h1>Órdenes</h1><p>Buscá, exportá y abrí cualquier venta para ver exactamente cómo llega Rentia a la ganancia real.</p></div>{canManage&&<div className="p-actions"><button type="button" className={`p-btn ${syncing?'p-spin':''}`} onClick={onSync} disabled={syncing}><RefreshCw className="p-i" aria-hidden="true"/>{syncing?'Actualizando…':'Actualizar'}</button></div>}</div>
    {(total>0||query||recentOrders.length||loading||loadError)?<>
      {summary&&tiles&&tilesEach&&<div className="p-ajord-tiles">
        <div className="p-ajord-tile"><small>Ganancia antes de publicidad</small><b className={summary.before<0?'p-ajord-red':''}>{money(tiles.before)}</b><span><strong>{money(tilesEach.before)}</strong>{` por venta · ${summary.sales.toLocaleString('es-AR')} ${summary.sales===1?'venta cobrada':'ventas cobradas'}`}</span></div>
        <div className="p-ajord-op" aria-hidden="true">−</div>
        <div className="p-ajord-tile"><small>Publicidad</small><b className={summary.ads>0?'p-ajord-red':''}>{money(tiles.minus>0?-tiles.minus:0)}</b><span><strong>{money(tilesEach.minus>0?-tilesEach.minus:0)}</strong> por venta, en promedio</span></div>
        <div className="p-ajord-op" aria-hidden="true">=</div>
        <div className="p-ajord-tile p-ajord-tileFinal"><small>Te quedó</small><b className={tiles.result<0?'p-ajord-red':'p-ajord-cyan'}>{money(tiles.result)}</b><span><strong>{money(tilesEach.result)}</strong> por venta · antes de gastos fijos</span></div>
      </div>}
      <div className="p-toolbar"><label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar por orden o medio de pago" aria-label="Buscar por orden o medio de pago"/></label><span className="p-sub" title="La lista incluye órdenes anuladas, pendientes de pago y reembolsadas. El tablero cuenta solo las ventas cobradas, por eso el número puede ser menor allá.">{total.toLocaleString('es-AR')} {total===1?'orden':'órdenes'} · incluye anuladas, pendientes de pago y reembolsos</span><button type="button" className="p-btn" style={{marginLeft:'auto'}} onClick={exportOrders} disabled={loading||Boolean(loadError)}><Download className="p-i" aria-hidden="true"/>Exportar CSV</button></div>
      {summary&&adTotal>0&&<div className="p-ajord-bar">
        <span>Publicidad de cada venta:</span>
        <div className="p-ajord-seg" role="group" aria-label="Publicidad de cada venta"><button type="button" aria-pressed={split==='igual'} className={split==='igual'?'p-on':''} onClick={()=>setSplit('igual')}>Igual para todas</button><button type="button" aria-pressed={split==='proporcional'} className={split==='proporcional'?'p-on':''} onClick={()=>setSplit('proporcional')}>Según el precio</button></div>
        <span className="p-ajord-help" ref={splitHelpRef}><button type="button" className={`p-ajord-q ${splitHelp?'p-on':''}`} onClick={()=>setSplitHelp(open=>!open)} aria-label="Qué es esto" aria-expanded={splitHelp}>?</button>{splitHelp&&<span className="p-ajord-pop" role="tooltip">
          No sabemos qué anuncio trajo cada venta, así que repartimos lo que gastaste en publicidad.<br/>
          <b>Igual para todas:</b>{` cada venta carga ${money(summary.adsEach)}.`}<br/>
          <b>Según el precio:</b> una venta más cara carga más publicidad que una barata.<br/>
          El total es el mismo: solo cambia cómo se reparte.
        </span>}</span>
      </div>}
      <div ref={tableStart}><OrderPagination total={total} page={current} onChange={next=>changePage(next)} position="top"/></div>
      {loading?<div className="p-empty" role="status">Cargando órdenes…</div>:loadError?<div className="p-empty" role="alert">{loadError} <button type="button" className="p-btn p-small" onClick={()=>setReload(value=>value+1)}>Reintentar</button></div>:<div className={`p-tableWrap p-fit p-reveal ${updating?'p-updating':''}`} aria-busy={updating}><table className="p-ajord-table">
        {/* La publicidad ya no tiene columna propia (era el mismo número en todas las filas): va como línea gris
            debajo de la ganancia final. En el celular cada fila se ve como una tarjeta (ver area-aj-ordenes.css). */}
        <thead><tr><th>Orden</th><th>Pago</th><th className="p-r">Venta</th><th className="p-r">Costos</th>
          <th className="p-r"><PgTip label="Antes de publicidad" title="Antes de publicidad">Lo que te deja la venta después de producto, envío, comisiones e impuestos. Todavía no resta la publicidad.</PgTip></th>
          <th className="p-r">Ganancia final</th></tr></thead>
        <tbody>{visibleOrders.map(order=>{const key=orderKey(order);const review=orderReturnNeedsReview(order);const excluded=notCounted(order);const flag=excluded||review?null:orderDataFlag(order);return <tr key={key} className={`p-click ${expandedOrder===key?'p-openRow':''}${excluded?' p-ajord-void':''}`} onClick={()=>setExpandedOrder(expandedOrder===key?null:key)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setExpandedOrder(expandedOrder===key?null:key);}}} tabIndex={0} aria-expanded={expandedOrder===key} aria-label={`Ver detalle de la orden ${order.order_number||order.external_order_id}`}>
          {/* Origen y fecha van en la misma celda que la orden, así la tabla entra en pantallas de 1280 px. */}
          <td className="p-ajord-id"><span className="p-chan" title={salesChannelLabel(order.provider)}>{order.provider==='mercadolibre'||order.provider==='tiendanube'||order.provider==='shopify'?<img src={order.provider==='mercadolibre'?'/brands/mercado-libre-icon.png':order.provider==='shopify'?'/brands/shopify.svg':'/brands/tiendanube-icon.png'} alt={salesChannelLabel(order.provider)}/>:null}<b>#{order.order_number||order.external_order_id}</b><small className="p-cd-orderDate"><span className="p-cd-dot">· </span>{date(order.source_created_at)}</small></span>{order.items.length>0&&<span className="p-cd-items" title={itemNames(order.items)}>{itemNames(order.items)}</span>}<small className="p-sub p-cd-itemsMeta">{[unitsLabel(order.items),order.provider!=='mercadolibre'&&order.provider!=='tiendanube'&&order.provider!=='shopify'?salesChannelLabel(order.provider):''].filter(Boolean).join(' · ')}</small>{flag&&<span className={`p-ajord-flag${flag.tone==='p-r'?' p-ajord-flagR':''}`}><TriangleAlert aria-hidden="true"/>{flag.label}</span>}</td>
          <td className="p-ajord-payCell"><div className="p-ajord-pay"><span className={`p-chip ${paymentTone(order)}`}>{orderPaymentLabel(order)}</span>{order.payment_method&&<small className="p-sub">{paymentMethodLabel(order.payment_method)}</small>}</div></td>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Venta</span><span className="p-ajord-val">{review?<><s className="p-sub">{money(order.total,order.currency)}</s><small className="p-ajord-sub">no suma a lo vendido</small></>:excluded?(unpaid(order)?<span className="p-sub" title="Todavía no se cobró: no suma a la facturación">{money(order.total,order.currency)}</span>:<s className="p-sub" title="No se concretó: no suma a la facturación">{money(order.total,order.currency)}</s>):money(order.total,order.currency)}</span></td>
          {excluded?<>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Costos</span><span className="p-ajord-val p-sub">–</span></td>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Antes de publicidad</span><span className="p-ajord-val p-sub">–</span></td>
          <td className="p-r p-ajord-final"><span className="p-ajord-lbl">Ganancia final</span><span className="p-ajord-val"><b className="p-ajord-no">No cuenta</b><small className="p-ajord-sub">{unpaid(order)?'Todavía no se cobró':'La venta no se concretó'}</small></span></td></>:review?(view=><>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Costos</span><span className="p-ajord-val">{order.refund_loss==null?<span className="p-sub">Por conciliar</span>:order.refund_loss>0?money(-order.refund_loss,order.currency):<span className="p-sub">{money(0,order.currency)}</span>}</span></td>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Antes de publicidad</span><span className="p-ajord-val">{refundResult(order)}</span></td>
          <td className="p-r p-ajord-final"><span className="p-ajord-lbl">Ganancia final</span><span className="p-ajord-val">{refundResult(order)}<small className="p-ajord-sub">{view.label}</small></span></td></>)(refundView(order)):(ads=>{const account=orderAccount(order,ads,moneyUnit(order.currency)),{final,costs}=account;return <>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Costos</span><span className="p-ajord-val">{money(costs>0?-costs:0,order.currency)}</span></td>
          <td className="p-r p-ajord-cell"><span className="p-ajord-lbl">Antes de publicidad</span><span className={`p-ajord-val ${account.before<0?'p-ajord-red':''}`}>{money(account.before,order.currency)}</span></td>
          <td className="p-r p-ajord-final"><span className="p-ajord-lbl">Ganancia final</span><span className="p-ajord-val">{final===null?<b className="p-sub">—</b>:<b className={final<0?'p-ajord-red':'p-ajord-green'}>{money(final,order.currency)}</b>}{ads?<small className="p-ajord-sub">{`${money(-ads,order.currency)} de publicidad`}</small>:null}</span></td></>;})(adsFor(order))}
        </tr>;})}{!orders.length&&<tr><td colSpan={6} className="p-empty">No encontramos órdenes con esa búsqueda.</td></tr>}</tbody>
      </table></div>}
      <OrderPagination total={total} page={current} onChange={next=>changePage(next,true)} position="bottom"/>
    </>:<EmptyData syncing={syncing} onSync={onSync}/>}
    {openOrder&&(()=>{const review=orderReturnNeedsReview(openOrder);const [stateLabel]=orderState(openOrder);const provisional=stateLabel!=='Completa';const excluded=notCounted(openOrder);return <>
      <button type="button" className="p-scrim p-open" onClick={()=>setExpandedOrder(null)} aria-label="Cerrar detalle"/>
      <aside className="p-drawer p-open" role="dialog" aria-modal="true" aria-label={`Detalle de la orden #${openOrder.order_number||openOrder.external_order_id}`}>
        <div className="p-drawerHead"><div><span className={`p-chip ${paymentTone(openOrder)}`}>{orderPaymentLabel(openOrder)}</span><h3>Orden #{openOrder.order_number||openOrder.external_order_id}</h3><span className="p-sub">{new Intl.DateTimeFormat('es-AR',{dateStyle:'long'}).format(new Date(openOrder.source_created_at))} · {salesChannelLabel(openOrder.provider)}</span></div><button type="button" className="p-iconBtn" onClick={()=>setExpandedOrder(null)} aria-label="Cerrar detalle"><X className="p-i" aria-hidden="true"/></button></div>
        <div className="p-drawerBody">
          <div className="p-grid p-g3" style={{marginBottom:16}}><div className="p-card p-kpi"><small>{review?'Venta original':'Venta'}</small><b className="p-mono" style={{fontSize:18}}>{money(openOrder.total,openOrder.currency)}</b></div><div className="p-card p-kpi"><small>Costos</small><b className="p-mono" style={{fontSize:18}}>{excluded?'—':review?(openOrder.refund_loss==null?'Por conciliar':money(openOrder.refund_loss,openOrder.currency)):money(orderAccount(openOrder,null,moneyUnit(openOrder.currency)).costs,openOrder.currency)}</b></div><div className="p-card p-kpi p-hero"><small>{excluded?'Ganancia':review?'Resultado':provisional?'Ganancia provisoria':'Ganancia antes de publicidad'}</small><b className="p-mono" style={{fontSize:18}}>{excluded?'No cuenta':review&&openOrder.refund_loss==null?'En revisión':money(openOrder.profit,openOrder.currency)}</b></div></div>
          {excluded&&<p className="p-warnLine" role="status">{unpaid(openOrder)?'Todavía no se cobró: esta orden no suma a la facturación, a los costos ni a la ganancia. Cuando se cobre, entra con sus costos.':'No se concretó: esta orden no suma a la facturación, a los costos ni a la ganancia.'}</p>}
          <OrderBreakdown order={openOrder} excluded={excluded} checking={checkingOrder===orderKey(openOrder)} checkMessage={commissionCheck?.orderId===orderKey(openOrder)?commissionCheck.message:null} onCheck={()=>void checkCommission(openOrder)} onRefresh={refreshOrders} adShare={adsFor(openOrder)} period={period}/>
        </div>
      </aside>
    </>;})()}
  </>;
}

function OrderBreakdown({order,excluded=false,checking,checkMessage,onCheck,onRefresh,adShare=null,period=''}:{adShare?:number|null;period?:string;order:OrderRow;excluded?:boolean;checking:boolean;checkMessage:string|null;onCheck:()=>void;onRefresh:()=>Promise<unknown>}) {
  const canManage=useContext(AccessContext);
  const money=useMoney();
  const [feeDraft,setFeeDraft]=useState(order.manual_commission_cost===null?'':String(order.manual_commission_cost));
  const [savingFee,setSavingFee]=useState(false);
  const [feeMessage,setFeeMessage]=useState('');
  async function saveFee(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(order.provider!=='tiendanube')return;
    const cost=parseCost(feeDraft);
    if (!feeDraft.trim()||!Number.isFinite(cost)||cost<0||cost>order.total) {setFeeMessage('Ingresá el costo exacto de procesamiento, sin superar el total de la venta.');return;}
    setSavingFee(true);setFeeMessage('Guardando…');
    try {
      const response=await fetch('/api/orders/commission',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId:order.external_order_id,cost})});
      if (!response.ok) {setFeeMessage('No pudimos guardar este costo.');return;}
      await onRefresh();setFeeMessage('Costo exacto guardado. Se recalculó la ganancia.');
    } catch {setFeeMessage('No pudimos guardar este costo.');}
    finally {setSavingFee(false);}
  }
  const unit=useMoneyUnit()(order.currency),account=orderAccount(order,adShare,unit);
  const returnReview=orderReturnNeedsReview(order);
  // Devolución ya conciliada: el producto y los cargos retenidos suman justo la pérdida.
  const kept=order.refund_adjustment,loss=order.refund_loss;
  const [lostProduct,...lostFees]=kept?roundAccount(loss??0,[loss==null?order.product_cost:loss-kept.shipping-kept.fees-kept.taxes-kept.extra,kept.shipping,kept.fees,kept.taxes,kept.extra],0,unit).costs:[account.product];
  // El costo de cada producto suma el renglón "Productos" de la cuenta.
  const itemCosts=roundInto(order.items.map(item=>Number(item.unit_cost)*Number(item.quantity)),account.product,unit);
  const claimOpen=order.post_sale?.claims.some(claim=>claim.status==='opened')||false;
  const productsMissing=order.items.some(item=>item.cost_source==='sin_costo');
  const commissionMissing=order.commission_source==='Sin costo de pago informado'||order.commission_source==='Mercado Libre · cargo pendiente';
  const commissionEstimated=order.commission_source.startsWith('Pago Nube · calculada');
  return <div className="p-orderDetail">
    <span className="p-eyebrowS">PRODUCTOS DE LA ORDEN</span>
    {order.items.map((item,index)=><div className="p-orderLine" key={item.external_line_id}><div className="p-kv"><span><b style={{color:'var(--text)'}}>{item.quantity}× {item.name}</b><small>{item.sku||'Sin SKU'} · {item.external_variant_id||item.external_product_id||'Identificador no informado'} · costo {sourceLabel(item.cost_source,order.provider).toLowerCase()}</small></span><b className="p-mono">{money(itemCosts[index],order.currency)}</b></div>{canManage&&<OrderItemCost provider={order.provider} orderId={order.external_order_id} lineId={item.external_line_id} currency={order.currency} cost={Number(item.unit_cost)} manual={item.cost_source==='orden_manual'} onRefresh={onRefresh}/>}</div>)}
    {!order.items.length&&<p className="p-sub">No hay líneas de producto disponibles para esta orden.</p>}
    {order.provider==='mercadolibre'&&<MeliOrderReview orderId={order.external_order_id} currency={order.currency} postSale={order.post_sale} canManage={canManage} onRefresh={onRefresh}/>}
    {order.provider==='mercadolibre'&&['refunded','charged_back'].includes(order.payment_status)&&<RefundAdjustmentEditor key={`${order.external_order_id}:${order.refund_adjustment?.confirmedAt||''}`} orderId={order.external_order_id} currency={order.currency} value={order.refund_adjustment} loss={order.refund_loss} canManage={canManage} onRefresh={onRefresh}/>}
    {order.arrival&&<div className="p-kv"><span>Llegó por</span><b style={{textAlign:'right'}}>{order.arrival.label}{(order.arrival.campaign||order.arrival.ad)&&<small className="p-sub" style={{display:'block',fontWeight:500}} translate="no">{[order.arrival.ad,order.arrival.campaign].filter(Boolean).join(' · ')}</small>}</b></div>}
    <div className="p-kv"><span>Medio de pago</span><b>{paymentMethodLabel(order.payment_method)||'No informado'}</b></div>
    {(order.payment_type||Number(order.payment_installments)>1)&&<div className="p-kv"><span>Forma de pago</span><b>{[order.payment_type?paymentMethodLabel(order.payment_type):null,Number(order.payment_installments)>1?`${order.payment_installments} cuotas`:'1 pago'].filter(Boolean).join(' · ')}</b></div>}
    {Number(order.payment_installments)>1&&<p className="p-sub" style={{fontSize:12,margin:'0 0 6px'}}>En cuotas sin interés, el cargo de la plataforma incluye el costo de financiarlas: por eso la comisión es más alta que en un pago.</p>}
    <div className="p-kv"><span>Origen de comisión</span><b style={{fontWeight:500,fontSize:12.5,textAlign:'right'}}>{order.commission_source}</b></div>
    {order.provider==='mercadolibre'&&<a className="p-linkBtn" href={`/panel?section=cargos-meli&billing-order=${encodeURIComponent(order.external_order_id)}&billing-period=${encodeURIComponent(order.source_created_at.slice(0,7)+'-01')}`}><Receipt className="p-i" aria-hidden="true"/>Ver cargos oficiales relacionados con esta orden</a>}
    <h4 style={{margin:'18px 0 4px'}}><span className="p-eyebrowS">CUENTA REAL</span></h4>
    {excluded?<div className="p-kv" style={{border:0}}><span>{orderCounting(order)==='unpaid'?'Todavía no se cobró':'La venta no se concretó'}</span><b className="p-sub">No cuenta</b></div>:<>
    {returnReview&&<p className="p-warnLine" role="status">{order.refund_adjustment?(order.refund_adjustment.kind==='full_not_shipped'?'Reembolso total confirmado manualmente: el producto no se envió. Solo se descuentan los cargos retenidos que confirmaste.':'Reembolso total confirmado manualmente: el cliente conservó el producto. La pérdida descuenta el costo del producto y los cargos retenidos que confirmaste, sin volver a descontar la venta.'):'Reembolso detectado. Esta orden no se cuenta como venta cobrada. Falta conciliar los cargos retenidos y el estado del producto; su resultado no es necesariamente cero.'}</p>}
    <div className="p-kv"><span>{returnReview?'Venta original':'Facturación'}</span><b className="p-mono">{money(order.total,order.currency)}</b></div>
    <div className="p-kv"><span>Productos{returnReview&&order.refund_adjustment&&order.refund_loss!=null?<small>{order.refund_adjustment.kind==='full_not_shipped'?'no se envió':'no recuperado'}</small>:null}</span><b className="p-mono">− {money(returnReview&&kept&&loss!=null?lostProduct:account.product,order.currency)}</b></div>
    <div className="p-kv"><span>Envío<small>{order.refund_adjustment?'retenido · ajuste manual':order.shipping_source}</small></span><b className="p-mono">{returnReview?(order.refund_adjustment?`− ${money(lostFees[0],order.currency)}`:'Por conciliar'):`− ${money(account.shipping,order.currency)}`}</b></div>
    <div className="p-kv"><span>Comisiones</span><b className="p-mono">{returnReview?(order.refund_adjustment?`− ${money(lostFees[1],order.currency)}`:'Por conciliar'):commissionMissing?'Pendiente':`− ${money(account.commission,order.currency)}`}</b></div>
    <div className="p-kv"><span>Impuestos{order.provider==='mercadolibre'&&<small>{order.refund_adjustment?'retenidos · ajuste manual':'configurados, no conciliados'}</small>}</span><b className="p-mono">{returnReview?(order.refund_adjustment?`− ${money(lostFees[2],order.currency)}`:'Por conciliar'):`− ${money(account.tax,order.currency)}`}</b></div>
    {!returnReview&&Number(order.mp_withheld)>0&&<p className="p-sub" style={{fontSize:12,margin:'0 0 6px'}}>Mercado Pago retuvo además {money(Number(order.mp_withheld),order.currency)}, que suelen ser impuestos. No se resta de esta ganancia.</p>}
    <div className="p-kv"><span>Gastos adicionales</span><b className="p-mono">{returnReview?(order.refund_adjustment?`− ${money(lostFees[3],order.currency)}`:'Por conciliar'):`− ${money(account.additional,order.currency)}`}</b></div>
    <div className="p-kv" style={{border:0,paddingTop:14}}><b>{returnReview?'Resultado de la devolución':commissionMissing||commissionEstimated||productsMissing||claimOpen?'Ganancia provisoria':'Ganancia antes de publicidad'} {!returnReview&&<small className="p-sub">{order.margin.toFixed(1).replace('.',',')}% margen</small>}</b><b className={`p-mono ${returnReview&&order.refund_loss==null?'':order.profit<0?'p-neg':'p-pos'}`} style={{fontSize:18}}>{returnReview&&order.refund_loss==null?'En revisión':money(order.profit,order.currency)}</b></div>
    {!returnReview&&account.ads!==null&&account.final!==null&&<><div className="p-kv"><span>Publicidad<small>promedio por venta · {period}</small></span><b className="p-mono p-neg">− {money(account.ads,order.currency)}</b></div>
    <div className="p-kv" style={{border:0,paddingTop:14}}><b>Ganancia final</b><b className={`p-mono ${account.final<0?'p-neg':'p-pos'}`} style={{fontSize:18}}>{money(account.final,order.currency)}</b></div></>}
    </>}
    {claimOpen&&!returnReview&&<p className="p-warnLine">Hay un reclamo abierto. El pago todavía no confirma un reembolso y esta ganancia no se considera confirmada.</p>}
    {productsMissing&&!returnReview&&!excluded&&<p className="p-warnLine">Hay productos sin costo configurado. La ganancia es provisoria y todavía no descuenta esos costos.</p>}
    {order.provider==='mercadolibre'&&<p className="p-warnLine p-soft">Este resultado usa los costos de la orden y los impuestos configurados. Los cargos mensuales, percepciones, retenciones y bonificaciones del reporte oficial aún requieren conciliación; no se descuentan dos veces. El período de facturación puede ser distinto al mes de la venta.</p>}
    {commissionMissing&&!excluded&&<p className="p-warnLine">{order.commission_missing_reason||'Falta el costo de procesamiento del pago.'} Esta ganancia todavía no lo descuenta.</p>}
    {commissionEstimated&&<p className="p-warnLine p-soft">Comisión calculada automáticamente con la tarifa pública de Pago Nube; el proveedor no informó el cargo exacto de esta orden.</p>}
    {order.provider==='tiendanube'&&order.payment_status==='paid'&&<div className="p-subcard"><button className="p-btn p-small" type="button" onClick={onCheck} disabled={checking}><RefreshCw className="p-i" aria-hidden="true"/>{checking?'Consultando Tiendanube…':'Comprobar costo de pago'}</button>{checkMessage&&<p className="p-warnLine p-soft" role="status">{checkMessage}</p>}
      {order.source_commission_cost===null&&(commissionMissing||commissionEstimated)&&<form className="p-field" style={{marginTop:12}} onSubmit={saveFee}><span className="p-fieldLabel">Costo exacto, si Tiendanube no lo entrega por API</span><div className="p-actions"><span className="p-input" style={{flex:1}}><span>$</span><input value={feeDraft} onChange={event=>setFeeDraft(event.target.value)} inputMode="decimal" placeholder="Ej.: 4276,14" aria-label="Costo exacto de procesamiento"/></span><button className="p-btn p-small p-primary" type="submit" disabled={savingFee}>{savingFee?'Guardando…':'Guardar costo'}</button></div>{feeMessage&&<small className="p-sub" role="status">{feeMessage}</small>}</form>}
    </div>}
    <small className="p-sub" style={{display:'block',marginTop:10}}>{excluded?'Sin costos: la orden no suma a la ganancia.':returnReview?(order.refund_loss==null?'Costos retenidos pendientes de conciliación':`Pérdida confirmada manualmente: ${money(order.refund_loss,order.currency)}`):`Costos totales: ${money(account.costs,order.currency)}`}</small>
  </div>;
}

