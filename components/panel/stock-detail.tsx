'use client';

import { useState, type ReactNode } from 'react';
import { PACE_DAYS, dayFromToday, type PlanSettings } from '../../lib/inventory-plan';
import { salesChannelLabel } from '../../lib/sales-channels';
import type { Lead } from '../../lib/stock-plan';
import type { StockItem } from '../../lib/stock-view';
import type { ProductSupplier } from '../../lib/stock-orders';
import type { ProductAnalyticsRow } from '../../app/panel/shared';
import { ChannelLogo, count } from './product-parts';
import Stepper from './stepper';
import { dayText, durText, orderText, rateText, saleDay } from './stock-text';
import { useSeesProfit } from '../../app/panel/shared';

type Item=StockItem<ProductAnalyticsRow>;
type Props={item:Item;settings:PlanSettings;lead:Lead|undefined;leadDays:number;supplier:ProductSupplier|undefined;mates:number;best:string|null;adsStopped:boolean;now:number;money:(value:number)=>string;canEdit:boolean;payment:ReactNode;onLead:(days:number|null,everyone:boolean)=>Promise<boolean>;onPacks:()=>void};

// Cuándo y cuánto pedir, con la línea de tiempo del pedido.
function OrderPlan({item:{row:{plan}},settings,leadDays,now,payment}:Props) {
  const profit=useSeesProfit(),wait=Math.max(0,plan.daysToOrder??0),span=Math.max(1,wait)+leadDays+settings.coverDays,posOrder=wait/span*100,posArrive=(wait+leadDays)/span*100,when=orderText(plan,now);
  return <section><h4>Cuándo y cuánto pedir</h4>
    <div className="p-op-answer">
      <div><small>Cuándo pedir</small><b>{when??'Hoy'}</b><span>{when===null?'Ya estás tarde: pedí cuanto antes':`Dentro de ${count(Math.floor(wait))} días, cuando te queden unas ${count(Math.round(plan.reorderPoint))} u.`}</span></div>
      <div><small>Cuánto pedir</small><b>{`${count(plan.orderQty)} unidades`}</b><span>{when===null?`Para llegar y cubrir ${settings.coverDays} días`:`Para cubrir ${settings.coverDays} días`}</span></div>
    </div>
    <div className="p-op-timeline" aria-hidden="true">
      {/* Si el pedido cae hoy o muy cerca, va en la misma marca que "Hoy" (si no, los textos se pisan). */}
      <span className="p-op-tl" style={{left:'0%',transform:'none',justifyItems:'start'}}><i style={{background:posOrder<=0?'var(--amber)':'var(--cyan)'}}/><span>{posOrder<=0?'Hoy pedís':posOrder<22?`Hoy · pedís el ${when}`:'Hoy'}</span></span>
      {posOrder>0&&<span className="p-op-tl" style={{left:`${posOrder}%`}}><i style={{background:'var(--amber)'}}/>{posOrder>=22?'Pedís':''}</span>}
      <span className="p-op-tl" style={{left:`${posArrive}%`}}><i style={{background:'var(--green)'}}/>Llega</span>
      <span className="p-op-tl" style={{left:'100%',transform:'translateX(-100%)',justifyItems:'end'}}><i style={{background:'#2c4863'}}/>Stock hasta acá</span>
    </div>
    {!profit?null:plan.cost?<div className="p-op-payRow">{payment}</div>:<p>Cargá su costo en Costos de productos para saber cuánta plata necesitás.</p>}
    <p className="p-pd-hint">{`Se calcula con lo que vendiste en ${PACE_DAYS} días y un colchón de ${settings.safetyDays} días. Los días a cubrir se cambian en «Armar pedido».`}</p>
  </section>;
}

// Plata parada: desde cuándo, hasta qué precio bajarlo y cuánto se recupera.
function Recover({item,best,money,now}:Props) {
  const profit=useSeesProfit(),{row,pace,exit}=item,{plan}=row,price=Number(row.price)||0,channel=salesChannelLabel(row.provider);
  const quiet=pace?.last?Math.round((now-Date.parse(pace.last))/86_400_000):null;
  return <section><h4>{profit?'Cómo recuperar esta plata':'Hace rato que no se vende'}</h4>
    <p>{!pace?'No se vendió en los últimos 30 días.':quiet===null?'No tenemos ninguna venta registrada de este producto.':`La última venta fue el ${saleDay(pace.last!)}, hace ${count(quiet)} días.`}{pace&&pace.units365>0&&<> <span>{pace.units365===1?'En el último año se vendió 1.':`En el último año se vendieron ${count(pace.units365)}.`}</span></>}</p>
    {exit&&<dl className="p-iv-exit">
      <div><dt>{`Precio de hoy en ${channel}`}</dt><dd className="p-mono">{price>0?money(price):'—'}</dd></div>
      <div><dt>{exit.room==='baja'?'Podés bajarlo hasta':'Necesita, como mínimo'}</dt><dd className="p-mono p-pos">{money(exit.floor)}</dd></div>
      <div><dt>{exit.room==='baja'?'Vendiendo todo a ese precio recuperás':'Lo que te costó este stock'}</dt><dd className="p-mono">{money(plan.value)}</dd></div>
    </dl>}
    {exit&&<p className="p-pd-hint">{exit.room==='baja'?`A ese precio no ganás ni perdés: cubre lo que te costó, la comisión, el envío y los impuestos de tus últimas ventas en ${channel}. No incluye publicidad.`:`Con el precio de hoy perdés plata en cada venta: no cubre lo que te cuesta, la comisión, el envío y los impuestos de tus últimas ventas en ${channel}.`}</p>}
    {profit&&!plan.cost&&<p>Cargá su costo en Costos de productos para saber cuánta plata tenés parada y hasta cuánto bajarlo.</p>}
    {best&&best!==row.product_name&&<p>{profit?`Otra opción: armar un combo con «${best}», que es lo que más vendés.`:`Una opción: armar un combo con «${best}», que es lo que más vendés.`}</p>}
  </section>;
}

function Pace({item,adsStopped}:Props) {
  const {row,pace,note}=item,{plan}=row,stock=(plan.stock||0),quarter=(pace?.units90||0)/90;
  const lasts=(rate:number)=>plan.stock===null||rate<=0?null:durText(stock/rate);
  return <section><h4>A qué ritmo se vende</h4>
    <ul className="p-iv-pace">{([['Últimos 30 días',plan.rate],['Últimos 90 días',quarter]] as const).map(([label,rate],index)=>index===1&&!pace?null:<li key={label}><span>{label}</span><b className="p-mono">{`${rateText(rate)} por día`}</b><small>{lasts(rate)===null?'—':`te alcanza para ${lasts(rate)}`}</small></li>)}</ul>
    {note?.kind==='freno'&&<p className="p-pd-warn"><span>{`Hace ${note.days} días que no se vende, así que el ritmo de 30 días puede engañar.`}</span>{adsStopped&&<> <span>Meta tiene frenados tus anuncios: si los volvés a prender, puede recuperar el ritmo.</span></>}</p>}
    {note?.kind==='sube'&&<p>{`Se vende más que antes: en los dos meses anteriores eran ${rateText(note.before)} por día.`}</p>}
    {note?.kind==='baja'&&<p>{`Se vende menos que antes: en los dos meses anteriores eran ${rateText(note.before)} por día.`}</p>}
  </section>;
}

function LeadTime({item,lead,leadDays,settings,supplier,mates,canEdit,onLead}:Props) {
  const [editing,setEditing]=useState(false),[days,setDays]=useState(leadDays),[everyone,setEveryone]=useState(true),[state,setState]=useState<''|'busy'|'error'>('');
  const save=async(value:number|null)=>{setState('busy');const done=await onLead(value,Boolean(mates)&&everyone);setState(done?'':'error');if(done)setEditing(false);};
  return <section><h4>Cuánto tarda en llegarte</h4>
    <p><b>{leadDays===1?'1 día':`${leadDays} días`}</b> <span>{lead?.from==='producto'?'Lo elegiste vos para este producto.':lead?.from==='importacion'?lead.item.received?`Es lo que tardó tu importación «${lead.item.name}».`:`Es lo que va a tardar tu importación «${lead.item.name}».`:'Es el tiempo general de tu tienda.'}</span>{supplier?.supplier&&<> <span>Se lo comprás a</span> <span translate="no">{supplier.supplier}</span>.</>}</p>
    {canEdit&&(!editing?<button type="button" className="p-linkBtn" onClick={()=>{setDays(leadDays);setEditing(true);}}>Cambiar para este producto</button>
    :<div className="p-iv-lead">
      <Stepper value={days} max={365} onChange={setDays} label={`Días que tarda ${item.row.product_name}`}/>
      <button type="button" className="p-btn p-small p-primary" disabled={state==='busy'} onClick={()=>void save(days)}>Guardar</button>
      {lead?.from==='producto'?<button type="button" className="p-linkBtn" disabled={state==='busy'} onClick={()=>void save(null)}>{`Volver al general (${settings.leadDays} días)`}</button>:<button type="button" className="p-linkBtn" onClick={()=>setEditing(false)}>Cancelar</button>}
      {mates>0&&<label className="p-op-orderAll"><input type="checkbox" checked={everyone} onChange={event=>setEveryone(event.target.checked)}/><span>{mates===1?'Usarlo también en el otro producto de este proveedor':`Usarlo también en los otros ${mates} productos de este proveedor`}</span></label>}
      {state==='error'&&<small className="p-op-payError" role="alert">No se pudo guardar. Probá de nuevo.</small>}
    </div>)}
  </section>;
}

export default function StockDetail(props:Props) {
  const {row}=props.item,{plan}=row;
  return <div className="p-pd-detail">
    <div className="p-iv-col">
      {plan.status==='no_controla'?<section><h4>No sabemos cuánto te queda</h4><p>Tu tienda tiene apagado el control de stock de este producto. Prendelo en la ficha del producto y Rentia lo va a tomar en la próxima actualización.</p></section>
      :plan.status==='sin_movimiento'?<Recover {...props}/>
      :plan.rate<=0?<section><h4>Sin stock y sin ventas</h4><p>No se vendió en los últimos 30 días, así que no hace falta pedirlo.</p></section>
      :plan.status==='sobrestock'?<section><h4>No hace falta pedir</h4><p><span>{`Al ritmo de los últimos 30 días te alcanza para ${durText(plan.days||0)}.`}</span> <span>{plan.cost?`Te sobran ${count(plan.extraUnits)} unidades: son ${props.money(plan.extraValue)} que podrías usar en otra cosa.`:`Te sobran ${count(plan.extraUnits)} unidades.`}</span></p>{plan.daysToOrder!==null&&plan.daysToOrder<730&&<p>{`Si el ritmo se mantiene, conviene volver a pedir el ${dayText(dayFromToday(plan.daysToOrder,props.now))}.`}</p>}</section>
      :<OrderPlan {...props}/>}
      {plan.stock!==null&&plan.rate>0&&<LeadTime {...props}/>}
    </div>
    <div className="p-iv-col">
      {plan.stock!==null&&plan.stock>0&&(plan.rate>0||(props.item.pace?.units90||0)>0)&&<Pace {...props}/>}
      {row.linkedStock.length>0&&<section><h4>También salen de este stock</h4><ul className="p-iv-links">{row.linkedStock.map(item=><li key={item.variantId}><ChannelLogo provider={item.provider}/><span translate="no">{item.name}</span><small>{item.units===1?'usa 1 por venta':`usa ${count(item.units)} por venta`}</small></li>)}</ul><button type="button" className="p-linkBtn" onClick={props.onPacks}>Verlos en Combos y packs</button></section>}
    </div>
  </div>;
}
