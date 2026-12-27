'use client';

import { useEffect, useState } from 'react';
import { date, money, paymentState, since, type Payment } from './format';

// Parte de la ficha que se carga al abrirla: uso del mes, notas internas, cobros y mails.
type Detail={sync:{provider:string;status:string;last_completed_at:string|null}[];emails:{kind:string;status:string;at:string}[];payments:Payment[];note:string;noteUpdatedAt:string|null;orders:{used:number;limit:number|null;skipped:number}};
const SHOWN=5;

export function StoreDetail({userId,channelName,mailName,saveNote}:{userId:string;channelName:(id:string)=>string;mailName:(kind:string)=>string;saveNote:(note:string)=>Promise<boolean>}) {
  const [detail,setDetail]=useState<Detail|null>(null);
  const [failed,setFailed]=useState(false);
  const [draft,setDraft]=useState('');
  const [state,setState]=useState<''|'saving'|'saved'|'error'>('');
  const [allMails,setAllMails]=useState(false);

  useEffect(()=>{
    let alive=true;
    fetch(`/api/admin/store?id=${encodeURIComponent(userId)}`,{cache:'no-store'}).then(response=>{ if (!response.ok) throw new Error('failed'); return response.json() as Promise<Detail>; })
      .then(data=>{ if (alive) { setDetail(data);setDraft(data.note); } }).catch(()=>{ if (alive) setFailed(true); });
    return ()=>{ alive=false; };
  },[userId]);

  async function save() {
    setState('saving');
    const ok=await saveNote(draft);
    if (ok) setDetail(current=>current&&{...current,note:draft.trim(),noteUpdatedAt:new Date().toISOString()});
    setState(ok?'saved':'error');
  }

  if (failed) return <section className="own-sec"><p className="note">No se pudieron cargar los cobros, los mails y las notas. Cerrá la ficha y volvé a abrirla.</p></section>;
  if (!detail) return <section className="own-sec"><p className="note">Cargando el resto de la ficha…</p></section>;
  const {orders}=detail;
  const mails=allMails?detail.emails:detail.emails.slice(0,SHOWN);
  return <>
    <section className="own-sec">
      <h3>Uso</h3>
      <dl className="own-kv">
        <dt>Órdenes del mes</dt><dd>{new Intl.NumberFormat('es-AR').format(orders.used)}{orders.limit===null?' · sin límite':` de ${new Intl.NumberFormat('es-AR').format(orders.limit)}`}{orders.skipped>0&&<span className="own-warnText"> · {orders.skipped} afuera por el límite</span>}</dd>
        {detail.sync.map(item=><div className="own-kvRow" key={item.provider}><dt>{channelName(item.provider)}</dt><dd>{item.status==='error'?<span className="own-warnText">La última lectura falló</span>:<>Leído {since(item.last_completed_at)}</>}</dd></div>)}
      </dl>
    </section>

    <section className="own-sec">
      <h3>Notas</h3>
      <textarea className="own-input own-note" rows={3} maxLength={2000} placeholder="Lo que quieras recordar de esta tienda" value={draft} onChange={event=>{setDraft(event.target.value);setState('');}} aria-label="Notas internas"/>
      <div className="own-inline"><button type="button" className="own-btn" disabled={state==='saving'||draft.trim()===detail.note} onClick={()=>void save()}>Guardar nota</button><span role="status" className="own-muted">{state==='saving'?'Guardando…':state==='saved'?'Guardada.':state==='error'?'No se pudo guardar. Probá de nuevo.':detail.noteUpdatedAt&&detail.note?`Última vez: ${date(detail.noteUpdatedAt)}`:'Solo las ven los dueños de Rentia.'}</span></div>
    </section>

    <section className="own-sec">
      <h3>Cobros</h3>
      {detail.payments.length===0?<p className="note">Sin cobros por Mercado Pago.</p>:<ul className="own-list">{detail.payments.map(item=>{const info=paymentState(item);return <li key={item.id}><span>{date(item.paid_at)}</span><b>{money(item.amount,item.currency)}</b><span className={`own-tag ${info.tone}`}>{info.label}</span></li>;})}</ul>}
    </section>

    <section className="own-sec">
      <h3>Mails que le mandamos</h3>
      {detail.emails.length===0?<p className="note">Ninguno todavía.</p>:<ul className="own-list mails">{mails.map((item,index)=><li key={`${item.kind}${item.at}${index}`}><span>{mailName(item.kind)}{item.status!=='sent'&&<em className="own-warnText"> · {item.status==='failed'?'no salió':'sin enviar'}</em>}</span><span className="own-muted">{date(item.at)}</span></li>)}</ul>}
      {detail.emails.length>SHOWN&&<button type="button" className="own-link" onClick={()=>setAllMails(value=>!value)}>{allMails?'Ver menos':`Ver los ${detail.emails.length}`}</button>}
    </section>
  </>;
}
