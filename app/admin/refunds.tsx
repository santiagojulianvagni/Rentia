'use client';

import { useCallback, useEffect, useState } from 'react';

// Devoluciones pendientes (baja de un plan anual, arrepentimiento) y pedidos del botón de
// arrepentimiento sin resolver. Nada mueve plata sin una confirmación explícita.
type Refund={id:number;user_id:string|null;provider:string;reason:string;paid_amount:number;refund_amount:number;currency:string;months_used:number|null;status:string;error:string|null;created_at:string;email:string|null;store_name:string|null};
type RefundPreview={items:{provider:string;amount:number;currency:string;paidAt:string|null}[];older:{amount:number;currency:string;paidAt:string|null}|null};
type Withdrawal={id:number;code:string;name:string;email:string;store:string|null;reason:string|null;user_id:string|null;created_at:string;plan_id:string|null;subscription_status:string|null;provider:string|null;refund_preview:RefundPreview|null};

const money=(value:number,currency:string)=>currency==='USD'?`USD ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(value)}`:`$ ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:0}).format(value)}`;
const date=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',year:'numeric'}).format(new Date(iso));
const days=(iso:string)=>Math.floor((Date.now()-new Date(iso).getTime())/86400000);
const REASONS:Record<string,string>={annual_cancel:'Baja de plan anual',withdrawal:'Arrepentimiento'};
// Qué se devuelve al resolver un pedido: solo cobros de los 10 días anteriores al pedido (o posteriores).
function previewText(item:Withdrawal) {
  const preview=item.refund_preview;
  if (!preview) return 'No se pudo calcular qué se devuelve.';
  if (preview.items.length) return `Se devuelve ${preview.items.map(refund=>`${money(refund.amount,refund.currency)} (cobro del ${refund.paidAt?date(refund.paidAt):'período en curso'})`).join(' y ')}${preview.items[0].provider==='shopify'?' en Shopify, a mano':' por Mercado Pago, a la misma tarjeta'}.`;
  if (preview.older) return `No se devuelve nada: el último cobro (${money(preview.older.amount,preview.older.currency)}${preview.older.paidAt?`, del ${date(preview.older.paidAt)}`:''}) es una renovación o es de más de 10 días antes del pedido. Si igual corresponde, devolvelo a mano.`;
  return 'No hay cobros para devolver.';
}
const ERRORS:Record<string,string>={already_resolved:'Ya estaba resuelta.',manual_only:'Esta se devuelve a mano.',provider_cancel_failed:'No se pudo cancelar el cobro en el medio de pago. Probá de nuevo.',refund_not_found:'No se encontró la devolución.',withdrawal_not_found:'No se encontró el pedido.'};

export function RefundsSection() {
  const [refunds,setRefunds]=useState<Refund[]|null>(null);
  const [withdrawals,setWithdrawals]=useState<Withdrawal[]>([]);
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState('');
  const load=useCallback(async()=>{
    const response=await fetch('/api/admin/billing',{cache:'no-store'});
    if (!response.ok) { setRefunds([]); return; }
    const data=await response.json().catch(()=>({})) as {refunds?:Refund[];withdrawals?:Withdrawal[]};
    setRefunds(data.refunds||[]);setWithdrawals(data.withdrawals||[]);
  },[]);
  useEffect(()=>{ const timer=window.setTimeout(()=>void load(),0); return ()=>window.clearTimeout(timer); },[load]);

  // Desde el mail se llega a /admin#devoluciones: la sección aparece después de cargar, así que se baja acá.
  const loaded=refunds!==null;
  useEffect(()=>{ if(loaded&&window.location.hash==='#devoluciones')document.getElementById('devoluciones')?.scrollIntoView({block:'start'}); },[loaded]);

  async function act(action:'refund'|'mark_manual'|'resolve_withdrawal'|'close_withdrawal',id:number,question:string) {
    if (!window.confirm(question)) return;
    setBusy(true);setNote('');
    try {
      const response=await fetch('/api/admin/billing',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,id})});
      const data=await response.json().catch(()=>({})) as {error?:string;refund?:Refund|null};
      if (!response.ok) setNote(ERRORS[data.error||'']||'No se pudo completar. Probá de nuevo.');
      else if (data.refund?.status==='failed') setNote(`Mercado Pago no hizo la devolución: ${data.refund.error||'error'}. Si ya no se puede por Mercado Pago, devolvé a mano y marcala.`);
      else setNote(action==='close_withdrawal'?'Listo: el pedido quedó cerrado sin cambios.':action==='resolve_withdrawal'?'Listo: el plan quedó cancelado y el pedido resuelto.':action==='refund'?'Listo: Mercado Pago hizo la devolución.':'Listo: quedó marcada como devuelta a mano.');
    } catch { setNote('No se pudo completar. Revisá tu conexión.'); }
    setBusy(false);
    void load();
  }

  return <section className="own-tools" id="devoluciones">
    <h2>Devoluciones</h2>
    {note&&<p role="status" className="own-alert" style={{background:'#0f3532',color:'#9ff3e9'}}>{note}</p>}
    <div className="own-table">
      {refunds===null?<div className="own-empty">Cargando…</div>:refunds.length===0&&withdrawals.length===0?<div className="own-empty">No hay devoluciones ni pedidos de arrepentimiento pendientes.</div>:<>
        {refunds.map(item=><div className="own-row" key={`r${item.id}`} style={{cursor:'default'}}>
          <div className="own-store"><b>{item.store_name||item.email||'Cuenta borrada'}</b><small>{REASONS[item.reason]||item.reason} · {item.provider==='shopify'?'Shopify':'Mercado Pago'} · {date(item.created_at)} (hace {days(item.created_at)} días)</small></div>
          <div className="own-sit"><span className={`own-tag ${item.status==='failed'?'red':'amber'}`}>Devolver {money(item.refund_amount,item.currency)}</span><small>Cobrado {money(item.paid_amount,item.currency)}{item.months_used?` · ${item.months_used} ${item.months_used===1?'mes usado':'meses usados'}`:''}{item.error?` · ${item.error}`:''}</small></div>
          <div className="own-when">{item.status==='failed'?'Falló':item.status==='manual'?'A mano':'Pendiente'}</div>
          <div className="own-inline">
            {item.provider==='mercadopago'&&<button type="button" className="own-btn primary" disabled={busy} onClick={()=>void act('refund',item.id,`¿Devolver ${money(item.refund_amount,item.currency)} por Mercado Pago a ${item.email||'esta cuenta'}? Va a la misma tarjeta y no se puede deshacer.`)}>Devolver por Mercado Pago</button>}
            <button type="button" className="own-btn" disabled={busy} onClick={()=>void act('mark_manual',item.id,`¿Marcar como devuelta a mano? Hacelo solo si ya devolviste ${money(item.refund_amount,item.currency)} por otro medio.`)}>Marcar como devuelta a mano</button>
          </div>
        </div>)}
        {withdrawals.map(item=><div className="own-row" key={`w${item.id}`} style={{cursor:'default'}}>
          <div className="own-store"><b>Arrepentimiento {item.code}</b><small>{[item.name,item.email,item.store].filter(Boolean).join(' · ')}</small></div>
          <div className="own-sit"><span className={`own-tag ${item.user_id?'amber':'gray'}`}>{item.user_id?`${item.plan_id||'free'} · ${item.subscription_status||'—'} · email sin verificar`:'Sin cuenta asociada'}</span><small>Pedido el {date(item.created_at)} (hace {days(item.created_at)} días){item.reason?` · ${item.reason}`:''}{item.user_id?` · ${previewText(item)}`:''}</small></div>
          <div className="own-when">{item.provider==='shopify'?'Shopify':item.provider==='mercadopago'?'Mercado Pago':'—'}</div>
          <div className="own-inline">
            <button type="button" className="own-btn primary" disabled={busy} onClick={()=>void act('resolve_withdrawal',item.id,item.user_id?`¿Resolver ${item.code}? El pedido llegó por el formulario público y el email no está verificado: antes, confirmalo con el titular escribiéndole al email de la cuenta. Se cancela el plan ahora y la cuenta pasa a Gratis. ${previewText(item)} No se puede deshacer.`:`¿Marcar ${item.code} como resuelto? No tiene una cuenta asociada: no se cancela ni se devuelve nada desde acá.`)}>Resolver</button>
            <button type="button" className="own-btn" disabled={busy} onClick={()=>void act('close_withdrawal',item.id,`¿Cerrar ${item.code} sin cambios? No se cancela el plan ni se devuelve nada. Hacelo si el pedido no corresponde (por ejemplo, fuera de plazo o si el titular no lo confirmó).`)}>Cerrar sin cambios</button>
          </div>
        </div>)}
      </>}
    </div>
  </section>;
}
