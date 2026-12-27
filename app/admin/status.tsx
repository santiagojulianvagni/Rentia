'use client';

import { useState } from 'react';
import type { AdminError } from '../../db/admin';
import type { ConnectionIssue } from '../../lib/admin-health';
import { monthName, since } from './format';

// Estado de Rentia: conexiones con problemas, gasto de Renti y errores. Y el registro de lo que se hizo acá.
type Issue=ConnectionIssue&{user_id:string;provider:string;store_name:string|null;email:string;is_test:boolean};
type Log={id:number;at:string;by:string;user_id:string|null;action:string;detail:string;store_name:string|null;email:string|null};
export type StatusData={connections:Issue[];connected:number;errors:AdminError[];assistant:{month:string;spent:number;budget:number;questions:number;stores:{user_id:string;store_name:string|null;questions:number;spent:number}[]};log:Log[]};

const number=new Intl.NumberFormat('es-AR');
const usd=(value:number)=>`USD ${new Intl.NumberFormat('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(value)}`;
const moment=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));
const ISSUES:Record<Issue['kind'],[string,string]>={
  reconnect:['Se desconectó','La tienda tiene que volver a conectarla desde Integraciones.'],
  failed:['La última lectura falló','Rentia vuelve a intentar sola, a más tardar mañana.'],
  stale:['Hace más de 2 días que no se actualiza','Debería actualizarse sola una vez por día.'],
  webhook:['No llegan los avisos al instante','Las ventas entran igual con la actualización diaria o al abrir el panel.'],
};
const ADS=['meta','tiktok','google_ads'];
export const realProblems=(data:StatusData|null)=>(data?.connections||[]).filter(item=>!item.is_test&&item.level==='red').length;

export function StatusSection({data,failed,channelName,onStore}:{data:StatusData|null;failed:boolean;channelName:(id:string)=>string;onStore:(userId:string)=>void}) {
  const [showTests,setShowTests]=useState(false);
  const [copied,setCopied]=useState('');
  if (!data) return <div className="own-table"><div className="own-empty">{failed?'No se pudo cargar. Recargá la página.':'Cargando…'}</div></div>;
  const listed=data.connections.filter(item=>showTests||!item.is_test);
  const hidden=data.connections.length-listed.length;
  const {assistant,errors}=data;
  const used=assistant.budget>0?Math.min(100,assistant.spent/assistant.budget*100):0;
  const tone=used>=100?'red':used>=80?'amber':'';
  async function copyErrors() {
    const text=errors.map(item=>`${item.last_seen_at} · ${item.source==='server'?'servidor':'navegador'} · ${item.path||'-'} · ${item.message} · ${item.count} veces`).join('\n');
    try { await navigator.clipboard.writeText(text);setCopied('Copiados.'); } catch { setCopied('No se pudieron copiar.'); }
  }
  return <>
    <section>
      <h2 className="own-h2">Conexiones con problemas</h2>
      <div className="own-table">
        {listed.length===0?<div className="own-empty">{hidden>0?'Ninguna de tus clientes.':data.connected===0?'Todavía no hay conexiones.':'Ninguna. Está todo conectado y al día.'}</div>:listed.map(item=>{const [title,help]=ISSUES[item.kind];return <div className="own-row own-line own-issue" key={item.user_id+item.provider} onClick={()=>onStore(item.user_id)}>
          <div className="own-store"><b>{item.store_name||'Sin nombre'}{item.is_test&&<span className="own-test">De prueba</span>}</b><small>{channelName(item.provider)} · {item.since?`leído ${since(item.since)}`:'nunca se leyó'}</small></div>
          <div className="own-sit"><span className={`own-tag ${item.level}`}>{title}</span><small>{item.kind==='failed'&&ADS.includes(item.provider)?'Se vuelve a intentar cuando la tienda abra su panel.':help}</small>{item.error&&<small className="own-code">{item.error}</small>}</div>
          <button type="button" className="own-btn" onClick={event=>{event.stopPropagation();onStore(item.user_id);}}>Ver tienda</button>
        </div>;})}
      </div>
      {(hidden>0||showTests)&&<p className="own-hidden">{showTests?'Estás viendo también las cuentas de prueba.':hidden===1?'1 problema en una cuenta de prueba, oculto.':`${hidden} problemas en cuentas de prueba, ocultos.`} <button type="button" className="own-link" onClick={()=>setShowTests(value=>!value)}>{showTests?'Ocultar':'Mostrar'}</button></p>}
    </section>

    <section className="own-tools">
      <h2 className="own-h2">Gasto de Renti en {monthName(assistant.month)}</h2>
      <div className="own-stat own-spend">
        <b>{usd(assistant.spent)}</b><small>de {usd(assistant.budget)} de tope por mes · {number.format(assistant.questions)} {assistant.questions===1?'pregunta':'preguntas'}</small>
        <div className="own-meter" role="meter" aria-label="Gasto de Renti" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used)}><i className={tone} style={{width:`${used}%`}}/></div>
        {assistant.stores.length>0&&<ul className="own-list spend">{assistant.stores.map(store=><li key={store.user_id}><span>{store.store_name||'Cuenta borrada'}</span><span className="own-muted">{number.format(store.questions)} {store.questions===1?'pregunta':'preguntas'}</span><b>{usd(store.spent)}</b></li>)}</ul>}
      </div>
      <p className="own-hidden">Es un cálculo con los precios de Claude y suma también las cuentas de prueba. Al llegar al tope, Renti se frena sola hasta el mes siguiente.</p>
    </section>

    <section className="own-tools">
      <div className="own-headRow"><h2 className="own-h2">Errores de los últimos 7 días</h2>{errors.length>0&&<span className="own-inline"><span role="status" className="own-muted">{copied}</span><button type="button" className="own-btn" onClick={()=>void copyErrors()}>Copiar la lista</button></span>}</div>
      <div className="own-table">
        {errors.length===0?<div className="own-empty">Ninguno.</div>:errors.map(item=><div className="own-row own-error" key={`${item.source}${item.path}${item.message}`}>
          <div className="own-store"><b className="own-wrap">{item.message}</b><small>{item.source==='server'?'En Rentia':'En el navegador de alguien'}{item.path?` · ${item.path}`:''}{item.store_name?` · ${item.store_name}`:''}</small></div>
          <div className="own-when">{since(item.last_seen_at)}<small>{item.count===1?'1 vez':`${number.format(item.count)} veces en total`}</small></div>
        </div>)}
      </div>
      <p className="own-hidden">Son mensajes técnicos: copiá la lista y pasásela a quien programa Rentia.</p>
    </section>
  </>;
}

export function LogSection({data,failed,onStore}:{data:StatusData|null;failed:boolean;onStore:(userId:string)=>void}) {
  return <section>
    <h2 className="own-h2">Lo que se hizo desde la administración</h2>
    <div className="own-table">
      {!data?<div className="own-empty">{failed?'No se pudo cargar. Recargá la página.':'Cargando…'}</div>:data.log.length===0?<div className="own-empty">Todavía no hay nada anotado. Se registra desde ahora.</div>:data.log.map(item=>{const userId=item.user_id;return <div className={`own-row own-log ${userId?'':'still'}`} key={item.id} onClick={userId?()=>onStore(userId):undefined}>
        <div className="own-store"><b className="own-wrap">{item.detail}</b><small>{item.store_name||item.email||'Sin cuenta asociada'}</small></div>
        <div className="own-when">{moment(item.at)}<small>{item.by==='vos'?'Vos':item.by}</small></div>
      </div>;})}
    </div>
  </section>;
}
