'use client';

import { useState } from 'react';

// Devoluciones pendientes (baja de un plan anual, arrepentimiento), pedidos del botón de
// arrepentimiento sin resolver e historial. Nada mueve plata sin una confirmación explícita.
type Refund={id:number;user_id:string|null;provider:string;reason:string;paid_amount:number;refund_amount:number;currency:string;months_used:number|null;status:string;error:string|null;created_at:string;email:string|null;store_name:string|null};
type RefundPreview={items:{provider:string;amount:number;currency:string;paidAt:string|null}[];older:{amount:number;currency:string;paidAt:string|null}|null};
type Withdrawal={id:number;code:string;name:string;email:string;store:string|null;reason:string|null;user_id:string|null;created_at:string;plan_id:string|null;subscription_status:string|null;provider:string|null;refund_preview:RefundPreview|null};
type History={key:string;reason:string;status:string;code:string|null;store_name:string|null;email:string|null;provider:string|null;amount:number|null;currency:string|null;resolved_at:string;by:string|null};
export type BillingData={refunds:Refund[];withdrawals:Withdrawal[];history:History[]};
type Action='refund'|'mark_manual'|'resolve_withdrawal'|'close_withdrawal';
type Result={error?:string;refund?:Refund|null;refunds?:Refund[];emailed?:boolean};

const money=(value:number,currency:string)=>currency==='USD'?`USD ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(value)}`:`$ ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:0}).format(value)}`;
const date=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',year:'numeric'}).format(new Date(iso));
const REASONS:Record<string,string>={annual_cancel:'Baja de plan anual',withdrawal:'Arrepentimiento'};
const PROVIDERS:Record<string,string>={shopify:'Shopify',mercadopago:'Mercado Pago'};
const PLANS:Record<string,string>={free:'Gratis',starter:'Starter',growth:'Growth',pro:'Pro',scale:'Scale',enterprise:'Enterprise'};
const CLOSED:Record<string,[string,string]>={done:['Devuelta','green'],manual:['Devuelta a mano','green'],cancelled:['Reemplazada por otra','gray'],no_refund:['Sin cobros para devolver','gray'],closed:['Cerrada sin cambios','gray']};

// Plazo que prometen los Términos: 10 días hábiles (de lunes a viernes, sin contar feriados).
const LIMIT_DAYS=10;
function businessDaysLeft(iso:string) {
  const day=new Date(iso);const today=new Date();
  day.setHours(0,0,0,0);today.setHours(0,0,0,0);
  for (let count=0;count<LIMIT_DAYS;) { day.setDate(day.getDate()+1); if (day.getDay()%6) count++; }
  const step=day>=today?1:-1;let left=0;
  for (const cursor=new Date(today);cursor.getTime()!==day.getTime();) { cursor.setDate(cursor.getDate()+step); if (cursor.getDay()%6) left+=step; }
  return left;
}
function deadline(iso:string):{text:string;tone:string} {
  const left=businessDaysLeft(iso);
  if (left<0) return {text:left===-1?'Venció hace 1 día hábil':`Venció hace ${-left} días hábiles`,tone:'red'};
  if (left===0) return {text:'Vence hoy',tone:'red'};
  return {text:left===1?'Queda 1 día hábil':`Quedan ${left} días hábiles`,tone:left<=3?'amber':'gray'};
}

// Qué se devuelve al resolver un pedido: solo cobros de los 10 días anteriores al pedido (o posteriores).
function previewText(item:Withdrawal) {
  const preview=item.refund_preview;
  if (!preview) return 'No se pudo calcular qué se devuelve.';
  if (preview.items.length) return `Se devuelve ${preview.items.map(refund=>`${money(refund.amount,refund.currency)} (cobro del ${refund.paidAt?date(refund.paidAt):'período en curso'})`).join(' y ')}${preview.items[0].provider==='shopify'?' en Shopify, a mano':' por Mercado Pago, al mismo medio de pago'}.`;
  if (preview.older) return `No se devuelve nada: el último cobro (${money(preview.older.amount,preview.older.currency)}${preview.older.paidAt?`, del ${date(preview.older.paidAt)}`:''}) es una renovación o es de más de 10 días antes del pedido. Si igual corresponde, devolvelo a mano.`;
  return 'No hay cobros para devolver.';
}
const ERRORS:Record<string,string>={already_resolved:'Ya estaba resuelta.',manual_only:'Esta se devuelve a mano.',provider_cancel_failed:'No se pudo cancelar el cobro en el medio de pago. Probá de nuevo.',refund_not_found:'No se encontró la devolución.',withdrawal_not_found:'No se encontró el pedido.'};

// Qué pasó de verdad, con el monto y si el aviso al cliente salió.
function outcome(action:Action,data:Result):{text:string;ok:boolean} {
  const mail=data.emailed?' Le avisamos por mail al cliente.':' El mail al cliente no salió: avisale vos.';
  const refunds=data.refunds??(data.refund?[data.refund]:[]);
  const failed=refunds.find(item=>item.status==='failed');
  const total=refunds.length?money(refunds.reduce((sum,item)=>sum+item.refund_amount,0),refunds[0].currency):'';
  if (action==='close_withdrawal') return {ok:true,text:'Listo: el pedido quedó cerrado sin cambios. No se le mandó ningún mail.'};
  if (failed) return {ok:false,text:`${action==='resolve_withdrawal'?'El plan quedó cancelado, pero ':''}Mercado Pago no hizo la devolución de ${money(failed.refund_amount,failed.currency)}: ${failed.error||'error'}. Si ya no se puede por Mercado Pago, devolvé a mano y marcala.`};
  if (action==='refund') return {ok:true,text:`Listo: se devolvieron ${total} por Mercado Pago.${mail}`};
  if (action==='mark_manual') return {ok:true,text:`Listo: la devolución de ${total} quedó marcada como hecha a mano.${mail}`};
  if (!refunds.length) return {ok:true,text:`Listo: el pedido quedó resuelto. No había cobros para devolver.${data.emailed?' Le avisamos por mail al cliente.':''}`};
  if (refunds.some(item=>item.status==='manual')) return {ok:true,text:`El plan quedó cancelado. Falta hacer la devolución de ${total} en Shopify: cuando esté, marcala acá abajo.${mail}`};
  return {ok:true,text:`Listo: se devolvieron ${total} por Mercado Pago y el plan quedó cancelado.${mail}`};
}

export function RefundsSection({data,reload}:{data:BillingData|null;reload:()=>Promise<void>}) {
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState<{text:string;ok:boolean}|null>(null);

  async function act(action:Action,id:number,question:string) {
    if (!window.confirm(question)) return;
    setBusy(true);setNote(null);
    try {
      const response=await fetch('/api/admin/billing',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,id})});
      const result=await response.json().catch(()=>({})) as Result&{refund?:(Refund&{emailed?:boolean})|null};
      setNote(response.ok?outcome(action,{...result,emailed:result.emailed??result.refund?.emailed}):{ok:false,text:ERRORS[result.error||'']||'No se pudo completar. Probá de nuevo.'});
    } catch { setNote({ok:false,text:'No se pudo completar. Revisá tu conexión.'}); }
    setBusy(false);
    void reload();
  }

  const pending=data?data.refunds.length+data.withdrawals.length:0;
  return <>
    {note&&<p role={note.ok?'status':'alert'} className={`own-alert ${note.ok?'ok':''}`}>{note.text}</p>}
    <section>
      <h2 className="own-h2">Para resolver{pending>0&&<> · {pending}</>}</h2>
      <div className="own-table">
        {data===null?<div className="own-empty">Cargando…</div>:pending===0?<div className="own-empty">No hay devoluciones ni pedidos de arrepentimiento pendientes.</div>:<>
          {data.withdrawals.map(item=>{const limit=deadline(item.created_at);return <div className="own-row own-refund" key={`w${item.id}`}>
            <div className="own-store"><b>Arrepentimiento {item.code}</b><small>{[item.name,item.email,item.store].filter(Boolean).join(' · ')}</small><small>Pedido el {date(item.created_at)}{item.provider?` · ${PROVIDERS[item.provider]||item.provider}`:''}{item.reason?` · ${item.reason}`:''}</small></div>
            <div className="own-sit"><span className={`own-tag ${limit.tone}`}>{limit.text}</span><small>{item.user_id?`${PLANS[item.plan_id||'free']||item.plan_id} · ${previewText(item)} El email no está verificado: confirmalo antes con el titular.`:'Sin cuenta asociada: no se cancela ni se devuelve nada desde acá.'}</small></div>
            <div className="own-inline">
              <button type="button" className="own-btn primary" disabled={busy} onClick={()=>void act('resolve_withdrawal',item.id,item.user_id?`¿Resolver ${item.code}? El pedido llegó por el formulario público y el email no está verificado: antes, confirmalo con el titular escribiéndole al email de la cuenta. Se cancela el plan ahora y la cuenta pasa a Gratis. ${previewText(item)} No se puede deshacer.`:`¿Marcar ${item.code} como resuelto? No tiene una cuenta asociada: no se cancela ni se devuelve nada desde acá.`)}>Resolver</button>
              <button type="button" className="own-btn" disabled={busy} onClick={()=>void act('close_withdrawal',item.id,`¿Cerrar ${item.code} sin cambios? No se cancela el plan ni se devuelve nada, y no se le avisa por mail. Hacelo si el pedido no corresponde (por ejemplo, fuera de plazo o si el titular no lo confirmó).`)}>Cerrar sin cambios</button>
            </div>
          </div>;})}
          {data.refunds.map(item=>{const limit=deadline(item.created_at);return <div className="own-row own-refund" key={`r${item.id}`}>
            <div className="own-store"><b>{item.store_name||item.email||'Cuenta borrada'}</b><small>{REASONS[item.reason]||item.reason} · {PROVIDERS[item.provider]||item.provider}</small><small>Desde el {date(item.created_at)}</small></div>
            <div className="own-sit"><span className={`own-tag ${item.status==='failed'?'red':limit.tone}`}>{item.status==='failed'?'Falló':limit.text}</span><small>Devolver {money(item.refund_amount,item.currency)} de {money(item.paid_amount,item.currency)}{item.months_used?` · ${item.months_used} ${item.months_used===1?'mes usado':'meses usados'}`:''}{item.error?` · ${item.error}`:''}</small></div>
            <div className="own-inline">
              {item.provider==='mercadopago'&&<button type="button" className="own-btn primary" disabled={busy} onClick={()=>void act('refund',item.id,`¿Devolver ${money(item.refund_amount,item.currency)} por Mercado Pago a ${item.email||'esta cuenta'}? Va al mismo medio de pago y no se puede deshacer.`)}>Devolver {money(item.refund_amount,item.currency)}</button>}
              <button type="button" className="own-btn" disabled={busy} onClick={()=>void act('mark_manual',item.id,`¿Marcar como devuelta a mano? Hacelo solo si ya devolviste ${money(item.refund_amount,item.currency)} por otro medio. Al cliente le llega un mail avisándole.`)}>Marcar como devuelta a mano</button>
            </div>
          </div>;})}
        </>}
      </div>
    </section>
    {data!==null&&<section className="own-tools">
      <h2 className="own-h2">Historial</h2>
      <div className="own-table">
        {data.history.length===0?<div className="own-empty">Todavía no hiciste ninguna devolución.</div>:data.history.map(item=>{const [label,tone]=CLOSED[item.status]||[item.status,'gray'];return <div className="own-row own-past" key={item.key}>
          <div className="own-store"><b>{item.store_name||item.email||'Cuenta borrada'}</b><small>{[REASONS[item.reason]||item.reason,item.code,item.provider?PROVIDERS[item.provider]||item.provider:null].filter(Boolean).join(' · ')}</small></div>
          <div className="own-when">{date(item.resolved_at)}{item.by&&<small>{item.by==='vos'?'La aprobaste vos':`La aprobó ${item.by}`}</small>}</div>
          <b className="own-amount">{item.amount===null?'—':money(item.amount,item.currency||'ARS')}</b>
          <span className={`own-tag ${tone}`}>{label}</span>
        </div>;})}
      </div>
    </section>}
  </>;
}
