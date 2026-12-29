'use client';
import {useState,type FormEvent} from 'react';
import {confirmDialog} from './panel/rp-confirm';
import type {MeliPostSale} from '../lib/meli-post-sale';
import {parseCost as parseAmount} from '../lib/amount-input';
import type {RefundAdjustment,RefundKind} from '../lib/refund-adjustment';

// Un monto guardado, como se escribe acá: con coma y hasta dos decimales.
const written=(value?:number|null)=>value?String(Math.round(value*100)/100).replace('.',','):'';

// Cerrar una devolución: qué pasó con el producto y qué cargos no volvieron. No mueve plata ni avisa a la tienda.
export function RefundAdjustmentEditor({provider,orderId,currency,value,loss,canManage,onRefresh}:{provider:string;orderId:string;currency:string;value?:RefundAdjustment|null;loss?:number|null;canManage:boolean;onRefresh:()=>Promise<unknown>}) {
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [kind,setKind]=useState<RefundKind|null>(value?.kind||null);
  const [amounts,setAmounts]=useState({shipping:written(value?.shipping),fees:written(value?.fees),taxes:written(value?.taxes),extra:written(value?.extra)});
  async function submit(event:FormEvent) {
    event.preventDefault();
    const numbers=Object.fromEntries(Object.entries(amounts).map(([key,text])=>[key,text.trim()?parseAmount(text):0]));
    if(!kind){setMessage('Elegí qué pasó con el producto.');return;}
    if(Object.values(numbers).some(number=>!Number.isFinite(number)||number<0||number>1e9)){setMessage('Revisá los montos: tienen que ser números.');return;}
    await save({version:1,kind,...numbers});
  }
  async function save(adjustment:unknown) {
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/orders/refund-adjustment',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({provider,orderId,adjustment,confirm:true})});
      if(!response.ok)throw new Error('unavailable');
      await onRefresh();setOpen(false);
    }catch{setMessage('No pudimos guardarlo. Probá de nuevo.');}
    finally{setBusy(false);}
  }
  const reopen=()=>void confirmDialog({title:'¿Volver a abrir esta devolución?',message:'Va a quedar otra vez por revisar.',confirmLabel:'Volver a abrirla',danger:true}).then(ok=>{if(ok)void save(null);});
  return <div className="p-subcard p-refund">
    {value?<p className="p-od-closed"><b>{value.kind==='full_not_shipped'?'El producto no se perdió':'El producto no volvió'}</b><small>{`Lo cargaste el ${new Date(value.confirmedAt).toLocaleDateString('es-AR')}`}</small>{loss==null&&<small>Falta el costo del producto para saber cuánto perdiste.</small>}</p>:<><b>¿Qué pasó con el producto?</b><p className="p-sub">Contanos y la devolución queda cerrada. No le devuelve plata a nadie: es solo para tu cuenta.</p></>}
    {canManage&&!open&&<button className="p-btn p-small" type="button" onClick={()=>setOpen(true)} disabled={busy}>{value?'Cambiar':'Cerrar la devolución'}</button>}
    {open&&<form onSubmit={submit}>
      <fieldset className="p-choices" style={{border:0,padding:0,margin:'12px 0 0'}}><legend className="p-fieldLabel">Elegí una</legend>
        <label className="p-check"><input type="radio" name={`refund-kind-${orderId}`} checked={kind==='full_not_shipped'} onChange={()=>setKind('full_not_shipped')}/> <span>Lo tengo yo: no se envió o me lo devolvieron</span></label>
        <label className="p-check"><input type="radio" name={`refund-kind-${orderId}`} checked={kind==='full_keep_product'} onChange={()=>setKind('full_keep_product')}/> <span>Lo perdí: se lo quedó el cliente o volvió roto</span></label></fieldset>
      <p className="p-fieldLabel p-od-chargesTitle">¿Te cobraron algo que no te devolvieron? Si no, dejalo vacío.</p>
      <div className="p-grid p-g2">{([['shipping','Envío'],['fees','Comisiones'],['taxes','Impuestos'],['extra','Otros cargos']] as const).map(([key,label])=><label className="p-field" key={key}><span className="p-fieldLabel">{label}</span><span className="p-input"><span>{currency==='ARS'?'$':currency}</span><input inputMode="decimal" value={amounts[key]} placeholder="0" onChange={event=>setAmounts({...amounts,[key]:event.target.value})}/></span></label>)}</div>
      <div className="p-actions"><button className="p-btn p-small p-primary" disabled={busy}>{busy?'Guardando…':'Guardar'}</button><button className="p-btn p-small p-ghost" type="button" disabled={busy} onClick={()=>{setOpen(false);setMessage('');}}>Cancelar</button>{value&&<button className="p-btn p-small p-ghost" type="button" disabled={busy} onClick={reopen}>Volver a abrirla</button>}</div>
    </form>}
    {message&&<p className="p-warnLine p-soft" role="status">{message}</p>}
  </div>;
}

export function OrderItemCost({provider,orderId,lineId,currency,cost,manual,onRefresh}:{provider:string;orderId:string;lineId:string;currency:string;cost:number;manual:boolean;onRefresh:()=>Promise<unknown>}) {
  const [open,setOpen]=useState(false),[draft,setDraft]=useState(written(cost)),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function save(event:FormEvent) {
    event.preventDefault();const value=parseAmount(draft);
    if(!draft.trim()||!Number.isFinite(value)||value<0||value>1e9){setMessage('Ingresá el costo por unidad.');return;}
    await submit(value);
  }
  async function submit(value:number|null) {
    setBusy(true);setMessage('');
    try {const response=await fetch('/api/orders/item-cost',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({provider,orderId,lineId,cost:value})});if(!response.ok)throw new Error();await onRefresh();setMessage(value===null?'Listo: usa el costo de siempre.':'Costo guardado para esta venta.');setOpen(false);}catch{setMessage('No pudimos guardar el costo. Probá de nuevo.');}finally{setBusy(false);}
  }
  return <div className="p-lineCost"><button className="p-btn p-small" type="button" onClick={()=>setOpen(!open)} disabled={busy}>{cost>0?'Cambiar el costo':'Cargar el costo'}</button>{open&&<form onSubmit={save} className="p-lineCostForm"><span className="p-input" style={{maxWidth:220}}><span>{currency==='ARS'?'$':currency}</span><input value={draft} onChange={event=>setDraft(event.target.value)} inputMode="decimal" placeholder="Costo de cada uno" aria-label={`Costo por unidad (${currency})`}/></span><button className="p-btn p-small p-primary" disabled={busy}>{busy?'Guardando…':'Guardar costo'}</button>{manual&&<button className="p-btn p-small p-ghost" type="button" disabled={busy} onClick={()=>void submit(null)}>Usar el de siempre</button>}<small className="p-sub">Cambia solo en esta venta. Para cambiarlo en todas, andá a Costo de productos.</small></form>}{message&&<p className="p-warnLine p-soft" role="status">{message}</p>}</div>;
}

export function MeliOrderReview({orderId,currency,postSale,canManage,onRefresh}:{orderId:string;currency:string;postSale:MeliPostSale|null|undefined;canManage:boolean;onRefresh:()=>Promise<unknown>}) {
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function review() {
    setBusy(true);setMessage('');
    try {const response=await fetch('/api/orders/mercadolibre-review',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId})});const data=await response.json() as {error?:string;postSale?:MeliPostSale};if(!response.ok){setMessage(data.error==='mercadolibre_import_busy'?'Estamos actualizando Mercado Libre. Probá de nuevo en unos segundos.':'No pudimos consultarlo. Probá de nuevo más tarde.');return;}await onRefresh();setMessage(data.postSale?.claimsError?'Actualizamos el pago, pero no los reclamos.':'Listo, está actualizado.');}catch{setMessage('No pudimos consultarlo. Probá de nuevo más tarde.');}finally{setBusy(false);}
  }
  const refund=postSale&&postSale.refundStatus!=='none',claims=postSale?.claims||[];
  return <div className="p-subcard">
    <b>Reclamos en Mercado Libre</b>
    {refund&&<p className="p-sub">{postSale.refundAmount===null?'Mercado Libre informó una devolución, pero no el monto.':`Mercado Libre informó una devolución de ${new Intl.NumberFormat('es-AR',{style:'currency',currency,maximumFractionDigits:0}).format(postSale.refundAmount)}.`}</p>}
    {claims.length?<div className="p-claims">{claims.map(claim=><span className={`p-chip ${claim.status==='opened'?'p-a':'p-n'}`} key={claim.id}>{claim.status==='opened'?'Reclamo abierto':'Reclamo cerrado'}</span>)}</div>:<p className="p-sub">{postSale?.claimsChecked?'Esta venta no tiene reclamos.':'Todavía no revisamos si tiene reclamos.'}</p>}
    {canManage&&<button className="p-btn p-small" type="button" onClick={()=>void review()} disabled={busy}>{busy?'Consultando…':postSale?.claimsChecked?'Volver a consultar':'Consultar'}</button>}
    {postSale?.claimsError&&<p className="p-warnLine" role="status">Mercado Libre no nos dejó ver los reclamos. Revisá la conexión en Integraciones.</p>}
    {message&&<p className="p-warnLine p-soft" role="status">{message}</p>}
  </div>;
}
