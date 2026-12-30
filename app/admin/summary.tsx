'use client';

import { useState } from 'react';
import type { BusinessSummary } from '../../lib/admin-summary';
import { PaymentInvoice, type BillTo } from './invoice';
import { date, money, monthName, paymentState, type Payment } from './format';

// Cómo viene el negocio: ingreso por mes, cobros, pruebas que terminan y los últimos meses.
export type SummaryPaymentRow=Payment&{user_id:string;email:string;store_name:string|null;is_test:boolean}&BillTo;
type PlanRequest={user_id:string;phone:string;message:string;created_at:string;email:string;store_name:string|null;owner_name:string|null};
export type SummaryData=BusinessSummary&{payments:SummaryPaymentRow[];requests:PlanRequest[]};
const PROVIDERS:Record<string,string>={shopify:'Shopify',mercadopago:'Mercado Pago'};

async function contacted(userId:string,reload:()=>Promise<void>) {
  if(!window.confirm('¿Ya la contactaste? El aviso se va de acá.')) return;
  await fetch('/api/admin/invoice',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'contacted',userId})}).catch(()=>undefined);
  await reload();
}

export function SummarySection({data,failed,stats,pendingRefunds,onRefunds,onStore,reload}:{reload:()=>Promise<void>;data:SummaryData|null;failed:boolean;stats:[string,number|null,string][];pendingRefunds:number;onRefunds:()=>void;onStore:(userId:string)=>void}) {
  const month=data?.months[0];
  const name=month?monthName(month.month):'el mes';
  return <>
    {pendingRefunds>0&&<div className="own-todo"><b>{pendingRefunds===1?'Tenés 1 devolución para resolver':`Tenés ${pendingRefunds} devoluciones para resolver`}</b><button type="button" className="own-btn primary" onClick={onRefunds}>Ver</button></div>}
    {data?.requests.map(item=><div className="own-todo" key={item.user_id}><div><b>{item.store_name||item.email} pide el plan Enterprise</b><small>{[item.owner_name,item.email,item.phone,date(item.created_at)].filter(Boolean).join(' · ')}</small>{item.message&&<small>«{item.message}»</small>}</div><div className="own-inline"><button type="button" className="own-btn" onClick={()=>onStore(item.user_id)}>Ver tienda</button><button type="button" className="own-btn primary" onClick={()=>void contacted(item.user_id,reload)}>Ya la contacté</button></div></div>)}
    {data?.rejected.map(store=><div className="own-todo red" key={store.user_id}><b>{store.store_name||store.email}: {PROVIDERS[store.provider||'']||'el medio de pago'} no pudo cobrar</b><button type="button" className="own-btn" onClick={()=>onStore(store.user_id)}>Ver tienda</button></div>)}
    {failed&&<p role="alert" className="own-alert">No se pudo cargar el resumen. Recargá la página.</p>}

    <div className="own-stats three">
      <div className="own-stat"><span>Ingreso por mes</span><b>{data?money(data.incomeUsd,'USD'):'…'}</b><small>{!data?' ':data.paying===0?'Todavía no hay clientes pagando':`${data.paying} ${data.paying===1?'cliente':'clientes'}${data.incomeArs===null?'':` · ${money(data.incomeArs,'ARS')} al dólar de hoy`}`}</small></div>
      <div className="own-stat"><span>Cobrado en {name}</span><b>{month?money(month.collected,'ARS'):'…'}</b><small>Por Mercado Pago</small></div>
      <div className="own-stat"><span>Devuelto en {name}</span><b>{month?money(month.refunded,'ARS'):'…'}</b><small>Por Mercado Pago</small></div>
    </div>
    <div className="own-stats">{stats.map(([label,value,color])=><div className="own-stat" key={label}><b>{value===null?'…':value}</b><span><i style={{background:color}}/>{label}</span></div>)}</div>

    <section>
      <h2 className="own-h2">Pruebas que terminan en los próximos 7 días</h2>
      <div className="own-table">
        {!data?<div className="own-empty">{failed?'No se pudo cargar.':'Cargando…'}</div>:data.trialsEnding.length===0?<div className="own-empty">Ninguna.</div>:data.trialsEnding.map(store=><div className="own-row own-line" key={store.user_id} onClick={()=>onStore(store.user_id)}>
          <div className="own-store"><b>{store.store_name||'Sin nombre'}</b><small>{store.email}</small></div>
          <div className="own-when">Termina el {date(store.trial_ends_at)}</div>
          <button type="button" className="own-btn" onClick={event=>{event.stopPropagation();onStore(store.user_id);}}>Ver tienda</button>
        </div>)}
      </div>
    </section>

    {data&&<section className="own-tools">
      <h2 className="own-h2">Últimos 6 meses</h2>
      <div className="own-table own-scroll"><table className="own-months">
        <thead><tr><th scope="col">Mes</th><th scope="col">Altas</th><th scope="col">Bajas</th><th scope="col">Cobrado</th><th scope="col">Devuelto</th></tr></thead>
        <tbody>{data.months.map(item=><tr key={item.month}><th scope="row">{monthName(item.month,'short')}</th><td>{item.signups}</td><td>{item.cancellations}</td><td>{money(item.collected,'ARS')}</td><td>{money(item.refunded,'ARS')}</td></tr>)}</tbody>
      </table></div>
      <p className="own-hidden">Las cuentas de prueba no se cuentan. Lo que cobra Shopify suma en el ingreso por mes, pero no en lo cobrado: Shopify no nos avisa cada cobro.</p>
    </section>}
  </>;
}

export function PaymentsSection({data,failed,onStore,reload}:{data:SummaryData|null;failed:boolean;onStore:(userId:string)=>void;reload:()=>Promise<void>}) {
  const [showTests,setShowTests]=useState(false);
  const [pending,setPending]=useState(false);
  const all=data?.payments||[];
  const counted=all.filter(item=>showTests||!item.is_test);
  const hidden=all.length-counted.length;
  const missing=counted.filter(item=>item.status==='approved'&&!item.invoices?.includes('factura'));
  const listed=pending&&missing.length>0?missing:counted;
  return <section>
    <div className="own-headRow"><h2 className="own-h2">Cobros de los últimos 6 meses</h2>{missing.length>0&&<button type="button" className={`own-chip ${pending?'on':''}`} aria-pressed={pending} onClick={()=>setPending(value=>!value)}>Sin factura<small>{missing.length}</small></button>}</div>
    <div className="own-table">
      {!data?<div className="own-empty">{failed?'No se pudo cargar. Recargá la página.':'Cargando…'}</div>:listed.length===0?<div className="own-empty">{hidden>0?'No hay cobros de clientes todavía.':'Todavía no hay cobros.'}</div>:listed.map(item=>{const state=paymentState(item);return <div className="own-row own-past own-pay" key={item.id} onClick={()=>onStore(item.user_id)}>
        <div className="own-store"><b>{item.store_name||'Sin nombre'}{item.is_test&&<span className="own-test">De prueba</span>}</b><small>{item.email}</small></div>
        <div className="own-when">{date(item.paid_at)}</div>
        <b className="own-amount">{money(item.amount,item.currency)}</b>
        <span className={`own-tag ${state.tone}`}>{state.label}</span>
        {(item.status==='approved'||item.refunded>0||item.invoices)&&<PaymentInvoice payment={item} reload={reload}/>}
      </div>;})}
    </div>
    {data&&(hidden>0||showTests)&&<p className="own-hidden">{showTests?'Estás viendo también los cobros de cuentas de prueba.':hidden===1?'1 cobro de una cuenta de prueba oculto.':`${hidden} cobros de cuentas de prueba ocultos.`} <button type="button" className="own-link" onClick={()=>setShowTests(value=>!value)}>{showTests?'Ocultar':'Mostrar'}</button></p>}
    <p className="own-hidden">Son los cobros por Mercado Pago. Los de Shopify se ven en tu cuenta de socio de Shopify.</p>
  </section>;
}
