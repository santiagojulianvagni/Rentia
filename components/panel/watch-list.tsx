'use client';

import { useState, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronDown, X } from 'lucide-react';
import { isHidden, type AlertMark } from '../../lib/alert-marks';
import type { BusinessAlert } from '../../lib/alerts';
import { alertTone, type WatchedAlert } from './alerts-bell';
import '../../app/panel/area-dashboard-top.css';

// De qué se trata cada alerta, en pocas palabras, para "Lo más urgente: …".
const TOPIC:Record<string,string>={sync:'una conexión que falló','meli-dispatch-overdue':'ventas atrasadas para despachar','meli-dispatch-today':'despachos que vencen hoy','carts-new':'carritos nuevos para escribirles','meli-reputation':'tu reputación en Mercado Libre','import-payments-overdue':'un pago de importación vencido','import-payments-soon':'un pago de importación que se acerca','import-late':'una importación que ya tendría que haber llegado',costs:'productos sin costo cargado',campaigns:'campañas que pierden plata',products:'productos que pierden plata','margin-low':'tu margen está bajo','margin-drop':'tu margen bajó','sales-drop':'tus ventas bajaron',stock:'productos con poco stock',cashflow:'cubrir los gastos fijos del mes'};
const topicOf=(id:string)=>TOPIC[id]||(id.startsWith('meta-account')?'tu cuenta de Meta':id.startsWith('dispatch-overdue')?'ventas atrasadas para despachar':id.startsWith('dispatch-today')?'despachos que vencen hoy':id.startsWith('meli-shipping-rule')?'el envío gratis de Mercado Libre':'mirá el detalle');

// Dashboard: una sola línea con todo lo que hay para mirar. Al tocarla se abre la misma lista de la
// campanita y, abajo, los avisos de Renti y la publicidad (children).
export default function WatchList({items,ready,onMark,onOpen,onNavigate,children}:{onOpen?:(alert:BusinessAlert)=>void;items:WatchedAlert[];ready:boolean;onMark:(alerts:BusinessAlert[],state:AlertMark)=>void;onNavigate:(section:string)=>void;children?:ReactNode}) {
  const [open,setOpen]=useState(false);
  const visible=ready?items.filter(item=>!isHidden(item.state)):[],count=visible.length;
  const tone=count?alertTone[visible[0].alert.kind]:'g';
  return <section className={`p-watch p-reveal ${open?'is-open':''}`} aria-label="Cosas para mirar">
    <button type="button" className="p-watchHead" aria-expanded={open} aria-controls="p-watch-body" onClick={()=>setOpen(value=>!value)}>
      <span className={`p-watchCount p-tone-${tone}`} aria-hidden="true">{count||<Check/>}</span>
      <span className="p-watchText"><b>{count===0?(ready?'Nada urgente para mirar':'Revisando tus números…'):count===1?'1 cosa para mirar':`${count} cosas para mirar`}</b><small>{count?`Lo más urgente: ${topicOf(visible[0].alert.id)}`:'Tocá para ver los avisos de Renti y tu publicidad'}</small></span>
      <ChevronDown className="p-i p-watchArrow" aria-hidden="true"/>
    </button>
    <div className="p-watchBody" id="p-watch-body" hidden={!open}>
      {count>0&&<ul className="p-watchList">{visible.map(({alert})=><li key={alert.id}>
        <span className={`p-aic p-tone-${alertTone[alert.kind]}`} aria-hidden="true">{alert.icon}</span>
        <span className="p-watchItem"><b>{alert.title}</b><small>{alert.detail}</small>
          <button type="button" className="p-linkBtn" onClick={()=>{onMark([alert],'seen');if(onOpen)onOpen(alert);else onNavigate(alert.section);}}>{alert.action} <ArrowRight className="p-i" aria-hidden="true"/></button></span>
        <button type="button" className="p-watchHide" onClick={()=>onMark([alert],'dismissed')} aria-label={`Ocultar: ${alert.title}`} title="Ocultar"><X className="p-i" aria-hidden="true"/></button>
      </li>)}</ul>}
      {children}
    </div>
  </section>;
}
