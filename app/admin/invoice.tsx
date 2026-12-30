'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { formatCuit } from '../../lib/arca/rules';
import { BILLING_CONDITIONS, INVOICE_NAMES, type InvoiceKind } from '../../lib/plan-billing';

// Factura de un cobro del plan: con qué datos se hace y el PDF que baja la tienda.
export type BillTo={invoices?:string|null;bill_name?:string|null;bill_cuit?:string|null;bill_condition?:string|null;bill_address?:string|null};
type Paid=BillTo&{id:string;user_id:string;refunded:number};
const MAX_BYTES=3_000_000;
const ERRORS:Record<string,string>={not_pdf:'Ese archivo no es un PDF.',too_big:'El PDF pesa más de 3 MB.',payment_not_found:'No se encontró el cobro.'};
const read=(file:File)=>new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);});

export function PaymentInvoice({payment,reload}:{payment:Paid;reload:()=>Promise<void>}) {
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState('');
  const condition=BILLING_CONDITIONS.find(([id])=>id===payment.bill_condition)?.[1];
  const has=(kind:InvoiceKind)=>Boolean(payment.invoices?.split(',').includes(kind));
  // La nota de crédito solo tiene sentido si se devolvió algo.
  const kinds:InvoiceKind[]=payment.refunded>0||has('nota_credito')?['factura','nota_credito']:['factura'];

  async function send(body:Record<string,unknown>) {
    setBusy(true);setNote('');
    try {
      const response=await fetch('/api/admin/invoice',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:payment.user_id,paymentId:payment.id,...body})});
      const result=await response.json().catch(()=>({})) as {error?:string;emailed?:boolean;repeated?:boolean};
      if(!response.ok)setNote(ERRORS[result.error||'']||'No se pudo. Probá de nuevo.');
      else {setNote(body.action==='remove'?'Borrada.':result.emailed?'Subida. Le avisamos por mail.':result.repeated?'Subida. Ya le habíamos avisado por mail.':'Subida, pero el mail no salió.');await reload();}
    } catch {setNote('No se pudo. Revisá tu conexión.');}
    setBusy(false);
  }
  async function upload(kind:InvoiceKind,event:ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0];event.target.value='';
    if(!file)return;
    if(file.size>MAX_BYTES){setNote(ERRORS.too_big);return;}
    await send({action:'upload',kind,fileName:file.name,content:await read(file)});
  }
  return <div className="own-bill" onClick={event=>event.stopPropagation()}>
    <p>{payment.bill_cuit?[payment.bill_name,`CUIT ${formatCuit(payment.bill_cuit)}`,condition,payment.bill_address].filter(Boolean).join(' · '):'Todavía no cargó los datos para la factura.'}</p>
    {kinds.map(kind=><InvoiceButton key={kind} name={INVOICE_NAMES[kind]} href={has(kind)?`/api/admin/invoice?${new URLSearchParams({tienda:payment.user_id,pago:payment.id,tipo:kind})}`:null} busy={busy} onFile={event=>void upload(kind,event)} onRemove={()=>{if(window.confirm(`¿Borrar la ${INVOICE_NAMES[kind].toLowerCase()}? La tienda ya no la va a poder bajar.`))void send({action:'remove',kind});}}/>)}
    {note&&<span role="status">{note}</span>}
  </div>;
}

function InvoiceButton({name,href,busy,onFile,onRemove}:{name:string;href:string|null;busy:boolean;onFile:(event:ChangeEvent<HTMLInputElement>)=>void;onRemove:()=>void}) {
  const input=useRef<HTMLInputElement>(null);
  return <span className="own-inline">
    {href&&<><a className="own-link" href={href} target="_blank" rel="noopener noreferrer">Ver {name.toLowerCase()}</a><button type="button" className="own-link" disabled={busy} onClick={onRemove}>Borrar</button></>}
    <button type="button" className="own-btn" disabled={busy} onClick={()=>input.current?.click()}>{busy?'Subiendo…':href?'Cambiar':`Subir ${name.toLowerCase()}`}</button>
    <input ref={input} type="file" accept="application/pdf,.pdf" tabIndex={-1} aria-label={`Subir ${name.toLowerCase()}`} onChange={onFile}/>
  </span>;
}
