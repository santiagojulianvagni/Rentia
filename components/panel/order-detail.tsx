'use client';

import { useContext, useState, type FormEvent } from 'react';
import { Receipt, RefreshCw, X } from 'lucide-react';
import { MeliOrderReview, OrderItemCost, RefundAdjustmentEditor } from '../order-review';
import { AccessContext, parseCost, useMoney, useMoneyUnit, useSeesProfit, type OrderRow } from '../../app/panel/shared';
import { orderCounting, orderReturnNeedsReview, salesChannelLabel } from '../../lib/sales-channels';
import { RECENT_AVERAGE } from '../../lib/cost-engine';
import { orderPaymentLabel } from '../../lib/order-status';
import { orderAccount, orderDataFlag } from '../../lib/order-row-view';
import { roundAccount, roundInto } from '../../lib/rounding';
import { KIND_LABELS, paymentKind, paymentProcessor } from '../../lib/payment-costs';
import { paymentMethodLabel } from '../../lib/payment-methods';
import type { OrderSplit } from '../../lib/order-list';

export const paymentTone=(order:OrderRow)=>orderReturnNeedsReview(order)?'p-n':order.payment_status==='paid'&&order.status!=='cancelled'?'p-g':orderCounting(order)==='unpaid'?'p-a':'p-n';
const closable=(order:OrderRow)=>['mercadolibre','tiendanube','shopify'].includes(order.provider)&&['refunded','charged_back'].includes(order.payment_status);
// De dónde sale la comisión, en dos palabras. La real no lleva aclaración.
const feeNote=(source:string)=>source===RECENT_AVERAGE?'estimada: el promedio de tus últimas ventas con este medio':source.startsWith('Pago Nube · calculada')?'estimada: falta que Tiendanube informe la real':source.startsWith('Costo exacto')?'la cargaste vos':'';
const AD_NOTES:Record<OrderSplit,string>={dia:'',igual:'Lo mismo para cada venta del período',proporcional:'Según lo que vale la venta',anuncio:'Según por dónde llegó'};

// El detalle de una venta: primero cuánto dejó y la cuenta; después los productos y los datos de la compra.
export default function OrderDetail({order,ads,split,adsNote='',taxPending,onClose,onRefresh}:{order:OrderRow;ads:number|null;split:OrderSplit;adsNote?:string;taxPending:boolean;onClose:()=>void;onRefresh:()=>Promise<unknown>}) {
  const canManage=useContext(AccessContext),profit=useSeesProfit(),money=useMoney(),unit=useMoneyUnit()(order.currency);
  const pay=(value:number)=>money(value,order.currency),minus=(value:number)=>value>0?`− ${pay(value)}`:pay(0);
  const counting=orderCounting(order),returned=counting==='refund',counted=counting==='counted';
  const account=orderAccount(order,counted?ads:null,unit),flag=counted?orderDataFlag(order):null;
  const productsMissing=order.items.some(item=>item.cost_source==='sin_costo'),feeMissing=order.commission_source==='Sin costo de pago informado'||order.commission_source==='Mercado Libre · cargo pendiente',feeEstimated=order.commission_source.startsWith('Pago Nube · calculada');
  const processor=paymentProcessor(order.provider,order.payment_method),kind=paymentKind(order.payment_type,order.payment_method),installments=Number(order.payment_installments||0);
  const itemCosts=roundInto(order.items.map(item=>Number(item.unit_cost)*Number(item.quantity)),account.product,unit);
  const result=account.final??account.before,withAds=account.ads!==null&&account.ads>0;
  const kept=order.refund_adjustment,loss=order.refund_loss??null;
  const lost=kept&&loss!==null?roundAccount(loss,[loss-kept.shipping-kept.fees-kept.taxes-kept.extra,kept.shipping,kept.fees,kept.taxes,kept.extra],0,unit).costs:null;
  const renewal=order.subscription==='renewal',subscribed=order.subscription==='first';
  const payment=[order.payment_method?paymentMethodLabel(order.payment_method):null,kind==='unknown'||order.payment_method&&KIND_LABELS[kind]===paymentMethodLabel(order.payment_method)||kind==='account'&&processor==='Mercado Pago'?null:KIND_LABELS[kind]].filter(Boolean) as string[];
  return <>
    <button type="button" className="p-scrim p-open" onClick={onClose} aria-label="Cerrar detalle"/>
    <aside className="p-drawer p-open" role="dialog" aria-modal="true" aria-label={`Detalle de la orden #${order.order_number||order.external_order_id}`}>
      <div className="p-drawerHead"><div><span className={`p-chip ${paymentTone(order)}`}>{orderPaymentLabel(order)}</span><h3>{`Orden #${order.order_number||order.external_order_id}`}</h3><span className="p-sub"><span>{new Intl.DateTimeFormat('es-AR',{dateStyle:'long'}).format(new Date(order.source_created_at))}</span> · <span>{salesChannelLabel(order.provider)}</span></span></div><button type="button" className="p-iconBtn" onClick={onClose} aria-label="Cerrar detalle"><X className="p-i" aria-hidden="true"/></button></div>
      <div className="p-drawerBody p-orderDetail">
        {counted&&!profit&&<div className="p-od-hero"><small>Venta</small><b className="p-mono">{pay(order.total)}</b><span>{orderPaymentLabel(order)}</span></div>}
        {counted&&profit&&<>
          <div className="p-od-hero"><small>{flag?'Te quedó, por ahora':'Te quedó'}</small><b className={`p-mono ${result<0?'p-neg':'p-pos'}`}>{pay(result)}</b><span>{result<0?'Perdiste plata con esta venta.':`De cada $ 100 que pagó tu cliente, te quedaron ${pay(Math.round(result/Math.max(1,Number(order.total))*100))}.`}</span></div>
          {productsMissing&&<p className="p-warnLine">Falta el costo de un producto: todavía no está restado. Cargalo acá abajo.</p>}
          {feeMissing&&<p className="p-warnLine">{order.provider==='mercadolibre'?'Mercado Libre todavía no informó su comisión: no está restada. Rentia la vuelve a pedir sola.':'Falta la comisión del pago: todavía no está restada.'}</p>}
          {flag?.label==='Reclamo abierto'&&<p className="p-warnLine">Hay un reclamo abierto: hasta que se cierre, esta ganancia puede cambiar.</p>}
          <h4 className="p-od-title">La cuenta</h4>
          <div className="p-kv"><span>Venta</span><b className="p-mono">{pay(order.total)}</b></div>
          <div className="p-kv"><span>Productos</span><b className="p-mono">{productsMissing&&!account.product?<span className="p-od-miss">Falta</span>:minus(account.product)}</b></div>
          <div className="p-kv"><span>Envío{order.shipping_source==='promedio'?<small>tu costo promedio</small>:order.shipping_source==='falta'?<small>la tienda no informó el costo</small>:order.shipping_source==='sin_envio'?<small>marcaste que no lo pagás vos</small>:order.shipping_source==='pendiente'?<small>Mercado Libre todavía no lo informó</small>:null}</span><b className="p-mono">{minus(account.shipping)}</b></div>
          <div className="p-kv"><span><span>{processor?`Comisión de ${processor}`:'Comisión'}</span>{feeNote(order.commission_source)&&<small>{feeNote(order.commission_source)}</small>}</span><b className="p-mono">{feeMissing?<span className="p-od-miss">Falta</span>:minus(account.commission)}</b></div>
          {(account.tax>0||taxPending)&&<div className="p-kv"><span>Impuestos</span><b className="p-mono">{account.tax>0?minus(account.tax):<span className="p-od-miss">Sin confirmar</span>}</b></div>}
          {account.additional>0&&<div className="p-kv"><span>Gastos adicionales</span><b className="p-mono">{minus(account.additional)}</b></div>}
          {withAds&&<><div className="p-kv p-od-sum"><b>Antes de publicidad</b><b className="p-mono">{pay(account.before)}</b></div>
          <div className="p-kv"><span>Publicidad<small>{adsNote||AD_NOTES[split]}</small></span><b className="p-mono">{minus(account.ads!)}</b></div></>}
          {!withAds&&!renewal&&adsNote&&<div className="p-kv"><span>Publicidad<small>{adsNote}</small></span><b className="p-mono">{pay(0)}</b></div>}
          {renewal&&<div className="p-kv"><span>Publicidad<small>Es una renovación: a este cliente ya lo habías ganado</small></span><b className="p-mono">{pay(0)}</b></div>}
          <div className="p-kv p-od-sum"><b>{withAds?'Ganancia final':'Ganancia'}</b><b className={`p-mono ${result<0?'p-neg':'p-pos'}`}>{pay(result)}</b></div>
          {subscribed&&withAds&&!flag&&account.before>0&&<p className="p-od-renew"><RefreshCw className="p-i" aria-hidden="true"/><span>{`Es la primera compra de una suscripción. Las renovaciones no llevan publicidad: si se repite igual, cada una te deja ${pay(account.before)}.`}</span></p>}
          {Number(order.mp_withheld)>0&&<p className="p-sub p-od-note">{`Mercado Pago retuvo además ${pay(Number(order.mp_withheld))}, que suelen ser impuestos. No se resta de esta ganancia.`}</p>}
        </>}
        {!counted&&!returned&&<div className="p-od-hero"><small>{counting==='unpaid'?'Todavía no se cobró':'La venta no se concretó'}</small><b className="p-mono p-sub">{pay(order.total)}</b><span>{!profit?'No suma a tus ventas.':counting==='unpaid'?'No suma a tus ventas ni a tu ganancia. Cuando se cobre, entra con sus costos.':'No suma a tus ventas, a tus costos ni a tu ganancia.'}</span></div>}
        {returned&&!profit&&<div className="p-od-hero"><small>{order.payment_status==='partially_refunded'?'Devolviste una parte':'Venta devuelta'}</small><b className="p-mono p-sub">{pay(order.total)}</b><span>No suma a tus ventas.</span></div>}
        {returned&&profit&&<div id={`meli-review-${order.external_order_id}`} className="p-od-anchor">
          <div className="p-od-hero"><small>{loss===null?'Devolución sin cerrar':loss>0?'Perdiste con esta devolución':'Devolución cerrada, sin pérdida'}</small><b className={loss===null?'p-sub':`p-mono ${loss?'p-neg':'p-sub'}`}>{loss===null?'Por revisar':pay(loss>0?-loss:0)}</b><span>{order.payment_status==='partially_refunded'?`La venta era de ${pay(order.total)} y devolviste una parte. Por ahora no suma a tus ventas ni a tu ganancia.`:`La venta era de ${pay(order.total)} y no suma a tus ventas.`}</span></div>
          {lost&&loss!==null&&loss>0&&<><h4 className="p-od-title">Lo que perdiste</h4>{([['El producto',0],['Envío que no te devolvieron',1],['Comisiones que no te devolvieron',2],['Impuestos que no te devolvieron',3],['Otros cargos',4]] as const).filter(([,index])=>lost[index]>0).map(([label,index])=><div className="p-kv" key={label}><span>{label}</span><b className="p-mono">{minus(lost[index])}</b></div>)}</>}
          {closable(order)&&<RefundAdjustmentEditor key={`${order.external_order_id}:${kept?.confirmedAt||''}`} provider={order.provider} orderId={order.external_order_id} currency={order.currency} value={kept} loss={loss} canManage={canManage} onRefresh={onRefresh}/>}
        </div>}
        <h4 className="p-od-title">{order.items.length===1?'Producto':'Productos'}</h4>
        {order.items.map((item,index)=><div className="p-orderLine" key={item.external_line_id}><div className="p-kv"><span><b className="p-od-name" translate="no">{`${item.quantity} × ${item.name}`}</b>{profit&&<small>{item.cost_source==='sin_costo'?'Sin costo cargado':Number(item.quantity)>1?`Te costó ${pay(Number(item.unit_cost))} cada uno`:'Lo que te costó'}{item.cost_source==='orden_manual'&&<span> · lo cargaste para esta venta</span>}</small>}</span>{profit&&<b className="p-mono">{item.cost_source==='sin_costo'?<span className="p-od-miss">Falta</span>:pay(counted?itemCosts[index]:Number(item.unit_cost)*Number(item.quantity))}</b>}</div>{profit&&canManage&&(counted||returned)&&<OrderItemCost provider={order.provider} orderId={order.external_order_id} lineId={item.external_line_id} currency={order.currency} cost={Number(item.unit_cost)} manual={item.cost_source==='orden_manual'} onRefresh={onRefresh}/>}</div>)}
        {!order.items.length&&<p className="p-sub">El canal no nos informó los productos de esta venta.</p>}
        <h4 className="p-od-title">La compra</h4>
        <div className="p-kv"><span>Pagó con</span><b className="p-od-right">{payment.length?payment.map((label,index)=><span key={label}>{index>0&&' · '}<span>{label}</span></span>):<span>No informado</span>}{installments>1&&<small>{`${installments} cuotas`}</small>}</b></div>
        {(renewal||subscribed)&&<div className="p-kv"><span>Suscripción</span><b className="p-od-right"><span>{renewal?'Renovación':'Primera compra'}</span></b></div>}
        {order.arrival&&!renewal&&<div className="p-kv"><span>{order.arrival.key==='known'?'Cliente':'Llegó por'}</span><b className="p-od-right"><span>{order.arrival.label}</span>{(order.arrival.campaign||order.arrival.ad)&&<small translate="no">{[order.arrival.ad,order.arrival.campaign].filter(Boolean).join(' · ')}</small>}</b></div>}
        {profit&&order.provider==='mercadolibre'&&<a className="p-linkBtn p-od-link" href={`/panel?section=cargos-meli&billing-order=${encodeURIComponent(order.external_order_id)}`}><Receipt className="p-i" aria-hidden="true"/><span>Ver los cargos de Mercado Libre por esta venta</span></a>}
        {profit&&order.provider==='mercadolibre'&&counting!=='unpaid'&&<MeliOrderReview orderId={order.external_order_id} currency={order.currency} postSale={order.post_sale} canManage={canManage} onRefresh={onRefresh}/>}
        {profit&&counted&&order.provider==='tiendanube'&&canManage&&(feeMissing||feeEstimated)&&<MissingFee order={order} onRefresh={onRefresh}/>}
      </div>
    </aside>
  </>;
}

type FeeCheck={outcome?:string;httpStatus?:number;commission?:number};
// La comisión que Tiendanube todavía no informó: se puede volver a pedir o cargar a mano.
function MissingFee({order,onRefresh}:{order:OrderRow;onRefresh:()=>Promise<unknown>}) {
  const money=useMoney();
  const [draft,setDraft]=useState(order.manual_commission_cost===null?'':String(order.manual_commission_cost));
  const [busy,setBusy]=useState<'check'|'save'|null>(null),[message,setMessage]=useState('');
  async function check() {
    setBusy('check');setMessage('');
    try {
      const response=await fetch('/api/integrations/tiendanube/commission-diagnostic',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId:order.external_order_id})});
      const result=await response.json() as FeeCheck;
      if(!response.ok)throw new Error('unavailable');
      if(result.outcome==='imported'){await onRefresh();setMessage(`Listo: Tiendanube informó ${money(result.commission||0,order.currency)} y ya está restado.`);}
      else if(result.outcome==='not_connected')setMessage('Primero conectá Tiendanube en Integraciones.');
      else if(result.outcome==='not_paid')setMessage('Tiendanube todavía no la marca como pagada.');
      else setMessage('Tiendanube todavía no informó la comisión de esta venta. Rentia la vuelve a pedir sola; si la sabés, cargala acá.');
    }catch{setMessage('No pudimos consultarla. Probá de nuevo en unos minutos.');}
    finally{setBusy(null);}
  }
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cost=parseCost(draft);
    if(!draft.trim()||!Number.isFinite(cost)||cost<0||cost>order.total){setMessage('Escribí un monto que no supere el total de la venta.');return;}
    setBusy('save');setMessage('');
    try {
      const response=await fetch('/api/orders/commission',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId:order.external_order_id,cost})});
      if(!response.ok)throw new Error('unavailable');
      await onRefresh();setMessage('Guardada. Ya la restamos de la ganancia.');
    }catch{setMessage('No pudimos guardarla. Probá de nuevo.');}
    finally{setBusy(null);}
  }
  return <div className="p-subcard"><b>¿Cuánto te cobraron de comisión?</b><p className="p-sub">Si la sabés, cargala. Si no, podemos volver a preguntarle a Tiendanube.</p>
    <form className="p-od-fee" onSubmit={save}><span className="p-input"><span>$</span><input value={draft} onChange={event=>setDraft(event.target.value)} inputMode="decimal" placeholder="Ej.: 4276,14" aria-label="Comisión de esta venta"/></span><button className="p-btn p-small p-primary" type="submit" disabled={busy!==null}>{busy==='save'?'Guardando…':'Guardar'}</button><button className="p-btn p-small" type="button" onClick={()=>void check()} disabled={busy!==null}><RefreshCw className="p-i" aria-hidden="true"/><span>{busy==='check'?'Consultando…':'Preguntarle a Tiendanube'}</span></button></form>
    {message&&<p className="p-warnLine p-soft" role="status">{message}</p>}
  </div>;
}
