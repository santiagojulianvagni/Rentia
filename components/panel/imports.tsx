'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Check, PackageOpen, Pencil, Plus, Ship, Trash2, X } from 'lucide-react';
import { importTotals, MAX_PAYMENTS, PAYMENT_CONCEPTS, PAYMENT_LABELS, type Currency, type ImportPayment, type ImportRecord, type PaymentConcept } from '../../lib/imports';
import { parseAmount } from './cash-accounts';
import { confirmDialog } from './rp-confirm';
import RpDate from './rp-date';
import RpSelect from './rp-select';

// Importaciones: cada compra al exterior con sus pagos (seña, saldo, flete, impuestos…), en dólares o en
// pesos. Rentia calcula el costo final por unidad y lo puede usar como costo del producto; los pagos
// pendientes salen en el calendario del Cashflow.
type ProductOption={variantId:number;label:string;cost:number};
type PaymentDraft={concept:PaymentConcept;label:string;amount:string;currency:Currency;date:string;paid:boolean};
type Draft={name:string;variantId:string;units:string;arrivalDate:string;received:boolean;payments:PaymentDraft[]};

const ERRORS:Record<string,string>={too_many_imports:'Llegaste al máximo de 200 importaciones: borrá alguna vieja.',unknown_product:'Ese producto ya no está en tu tienda. Elegí otro.',import_without_product:'Vinculá la importación a un producto para usar su costo.'};
const newPayment=(concept:PaymentConcept,currency:Currency):PaymentDraft=>({concept,label:'',amount:'',currency,date:'',paid:false});
const emptyDraft=():Draft=>({name:'',variantId:'',units:'',arrivalDate:'',received:false,payments:[newPayment('sena','USD'),newPayment('saldo','USD'),newPayment('flete','USD'),newPayment('impuestos','ARS')]});
const toDraft=(item:ImportRecord):Draft=>({name:item.name,variantId:item.variantId?String(item.variantId):'',units:String(item.units),arrivalDate:item.arrivalDate||'',received:item.received,payments:item.payments.map(payment=>({concept:payment.concept,label:payment.label||'',amount:String(payment.amount).replace('.',','),currency:payment.currency,date:payment.date||'',paid:payment.paid}))});
// Montos en dólares: sin decimales si son redondos; el costo por unidad, siempre con dos.
const usd=(value:number)=>`US$ ${value.toLocaleString('es-AR',{minimumFractionDigits:Number.isInteger(Math.round(value*100)/100)?0:2,maximumFractionDigits:2})}`;
const usdUnit=(value:number)=>`US$ ${value.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const shortDate=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'UTC'});
const dateLabel=(date:string)=>shortDate.format(new Date(`${date}T00:00:00Z`)).replace('.','');
// Hoy en Argentina, para marcar los pagos vencidos.
const todayAr=()=>new Date(Date.now()-3*3600000).toISOString().slice(0,10);
const overdue=(payment:Pick<ImportPayment,'paid'|'date'>)=>!payment.paid&&Boolean(payment.date)&&payment.date!<todayAr();
const paymentName=(payment:Pick<ImportPayment,'concept'|'label'>)=>payment.label?.trim()||PAYMENT_LABELS[payment.concept];
const paymentAmount=(payment:Pick<ImportPayment,'amount'|'currency'>,money:(value:number)=>string)=>payment.currency==='USD'?usd(payment.amount):money(payment.amount);

export default function Imports({money,canManage,usdRate,onCostApplied}:{money:(value:number)=>string;canManage:boolean;usdRate:number|null;onCostApplied:()=>Promise<unknown>}) {
  const [imports,setImports]=useState<ImportRecord[]|null>(null);
  const [products,setProducts]=useState<ProductOption[]>([]);
  const [failed,setFailed]=useState(false);
  const [editing,setEditing]=useState<number|'new'|null>(null);
  const [draft,setDraft]=useState<Draft>(emptyDraft());
  const [search,setSearch]=useState('');
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');
  const [notice,setNotice]=useState('');

  const load=useCallback(async()=>{
    const response=await fetch('/api/imports',{cache:'no-store'});
    if(!response.ok)throw new Error();
    const data=await response.json() as {imports:ImportRecord[]};
    setImports(data.imports);
  },[]);
  useEffect(()=>{
    queueMicrotask(()=>{load().catch(()=>setFailed(true));});
    fetch('/api/costs/products',{cache:'no-store'}).then(response=>response.ok?response.json():null).then((data:{products?:Array<{variant_id:number;product_name:string;sku:string|null;effective_cost:number;rentia_archived:number}>}|null)=>{
      setProducts((data?.products||[]).filter(row=>!row.rentia_archived).map(row=>({variantId:Number(row.variant_id),label:`${row.product_name}${row.sku?` · ${row.sku}`:''}`,cost:Number(row.effective_cost||0)})));
    }).catch(()=>undefined);
  },[load]);

  const productLabel=(variantId:number|null)=>variantId?products.find(item=>item.variantId===variantId)?.label||'Producto de tu tienda':null;
  const summary=useMemo(()=>{
    const list=imports||[];
    const totals=list.map(item=>({item,totals:importTotals(item,usdRate)}));
    const pending=totals.reduce((sum,{totals})=>sum+(totals.pendingArs||0),0);
    const next=totals.flatMap(({item})=>item.payments.filter(payment=>!payment.paid).map(payment=>({item,payment}))).sort((a,b)=>(a.payment.date||'9999').localeCompare(b.payment.date||'9999'))[0]||null;
    return {onTheWay:list.filter(item=>!item.received).length,pending,next,missingRate:totals.some(({totals})=>totals.totalArs===null)};
  },[imports,usdRate]);

  const start=(target:number|'new')=>{setEditing(target);setMessage('');setNotice('');setSearch('');setDraft(target==='new'?emptyDraft():toDraft(imports!.find(item=>item.id===target)!));};
  const setPayment=(index:number,patch:Partial<PaymentDraft>)=>setDraft(current=>({...current,payments:current.payments.map((payment,item)=>item===index?{...payment,...patch}:payment)}));

  async function submit(event:FormEvent) {
    event.preventDefault();
    if(!canManage||saving||editing===null)return;
    const units=Number(draft.units.replace(/\./g,''));
    if(!draft.name.trim()){setMessage('Poné un nombre, por ejemplo "Anteojos de sol · marzo".');return;}
    if(!Number.isInteger(units)||units<1){setMessage('Escribí cuántas unidades trae la importación.');return;}
    const payments:ImportPayment[]=[];
    for(const payment of draft.payments){
      if(!payment.amount.trim())continue;
      const amount=parseAmount(payment.amount);
      if(amount===null||amount<0){setMessage(`Revisá el monto de ${paymentName(payment)}.`);return;}
      payments.push({concept:payment.concept,...(payment.label.trim()?{label:payment.label.trim()}:{}),amount,currency:payment.currency,date:payment.date||null,paid:payment.paid});
    }
    setSaving(true);setMessage('');
    try {
      const body={name:draft.name.trim(),variantId:draft.variantId?Number(draft.variantId):null,units,arrivalDate:draft.arrivalDate||null,received:draft.received,payments};
      const response=await fetch('/api/imports',{method:editing==='new'?'POST':'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(editing==='new'?body:{...body,id:editing})});
      const data=await response.json().catch(()=>({})) as {error?:string};
      if(!response.ok)throw new Error(data.error);
      await load();setEditing(null);setNotice(editing==='new'?'Importación guardada.':'Cambios guardados.');
    } catch(error) {setMessage(ERRORS[error instanceof Error?error.message:'']||'No pudimos guardar la importación. Intentá de nuevo.');}
    finally {setSaving(false);}
  }

  async function remove(item:ImportRecord) {
    if(!await confirmDialog({title:`¿Borrar ${item.name}?`,message:'Se borran la importación y sus pagos. El costo que ya usaste en el producto no cambia.',confirmLabel:'Borrar importación',cancelLabel:'Cancelar',danger:true}))return;
    const response=await fetch('/api/imports',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id:item.id})}).catch(()=>null);
    if(!response?.ok){setNotice('No pudimos borrar la importación.');return;}
    await load().catch(()=>undefined);setEditing(null);setNotice('Importación borrada.');
  }

  async function apply(item:ImportRecord,cost:number) {
    const product=productLabel(item.variantId);
    const current=products.find(option=>option.variantId===item.variantId)?.cost||0;
    if(!await confirmDialog({title:'¿Usar este costo en el producto?',message:`${product}: el costo pasa de ${money(current)} a ${money(cost)} por unidad. Se recalcula la ganancia de las ventas que usan ese costo.`,confirmLabel:'Usar costo',cancelLabel:'Cancelar'}))return;
    const response=await fetch('/api/imports/apply',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:item.id,cost})}).catch(()=>null);
    if(!response?.ok){const data=response?await response.json().catch(()=>({})) as {error?:string}:{};setNotice(ERRORS[data.error||'']||'No pudimos actualizar el costo.');return;}
    await Promise.all([load().catch(()=>undefined),onCostApplied().catch(()=>undefined)]);
    setProducts(list=>list.map(option=>option.variantId===item.variantId?{...option,cost}:option));
    setNotice(`Listo: ${product} ahora cuesta ${money(cost)} por unidad.`);
  }

  const filtered=useMemo(()=>{const query=search.trim().toLowerCase();const list=query?products.filter(item=>item.label.toLowerCase().includes(query)):products;return list.slice(0,60);},[products,search]);
  const selectedProduct=draft.variantId?products.find(item=>String(item.variantId)===draft.variantId):null;
  const draftTotals=importTotals({units:Number(draft.units.replace(/\./g,''))||0,payments:draft.payments.filter(payment=>payment.amount.trim()).map(payment=>({concept:payment.concept,amount:parseAmount(payment.amount)||0,currency:payment.currency,date:null,paid:payment.paid}))},usdRate);

  const form=<form className="p-card p-reveal p-importForm" onSubmit={submit}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">{editing==='new'?'NUEVA IMPORTACIÓN':'EDITAR IMPORTACIÓN'}</span><h3>{editing==='new'?'¿Qué estás importando?':draft.name||'Importación'}</h3></div>
      <button type="button" className="p-iconBtn" aria-label="Cerrar" onClick={()=>{setEditing(null);setMessage('');}}><X aria-hidden="true"/></button></div>
    <div className="p-importFields">
      <label>Nombre<span className="p-input"><input value={draft.name} maxLength={80} disabled={saving} onChange={event=>setDraft({...draft,name:event.target.value})} placeholder="Anteojos de sol · marzo" aria-label="Nombre de la importación"/></span></label>
      <label>Unidades<span className="p-input"><input value={draft.units} disabled={saving} onChange={event=>setDraft({...draft,units:event.target.value.replace(/[^0-9.]/g,'')})} inputMode="numeric" placeholder="5.000" aria-label="Unidades"/></span></label>
      <label>Llega el<span className="p-input"><RpDate value={draft.arrivalDate} disabled={saving} onChange={event=>setDraft({...draft,arrivalDate:event.target.value})} aria-label="Fecha de llegada" placeholder="Sin fecha"/></span></label>
    </div>
    <div className="p-importProduct">
      <span className="p-fieldLabel">Producto de tu tienda <small>· opcional, para usar el costo final</small></span>
      <div className="p-importProductPick">
        <span className="p-input"><input value={search} disabled={saving} onChange={event=>setSearch(event.target.value)} placeholder="Buscar por nombre o SKU" aria-label="Buscar producto"/></span>
        <span className="p-input"><RpSelect value={draft.variantId} disabled={saving} onChange={event=>setDraft({...draft,variantId:event.target.value})} aria-label="Producto"><option value="">Sin vincular</option>{selectedProduct&&!filtered.includes(selectedProduct)&&<option value={String(selectedProduct.variantId)}>{selectedProduct.label}</option>}{filtered.map(item=><option key={item.variantId} value={String(item.variantId)}>{item.label}</option>)}</RpSelect></span>
      </div>
    </div>
    <span className="p-fieldLabel">Pagos</span>
    <div className="p-importPayments">
      {draft.payments.map((payment,index)=><div className="p-importPayment" key={index}>
        <span className="p-input"><RpSelect value={payment.concept} disabled={saving} onChange={event=>setPayment(index,{concept:event.target.value as PaymentConcept})} aria-label="Concepto">{PAYMENT_CONCEPTS.map(concept=><option key={concept} value={concept}>{PAYMENT_LABELS[concept]}</option>)}</RpSelect></span>
        {payment.concept==='otro'&&<span className="p-input"><input value={payment.label} maxLength={40} disabled={saving} onChange={event=>setPayment(index,{label:event.target.value})} placeholder="Qué es" aria-label="Nombre del pago"/></span>}
        <span className="p-tabs p-importCurrency" role="group" aria-label="Moneda">{(['USD','ARS'] as Currency[]).map(value=><button type="button" key={value} disabled={saving} className={payment.currency===value?'p-on':undefined} aria-pressed={payment.currency===value} onClick={()=>setPayment(index,{currency:value})}>{value==='USD'?'US$':'$'}</button>)}</span>
        <span className="p-input"><input value={payment.amount} disabled={saving} onChange={event=>setPayment(index,{amount:event.target.value.replace(/[^0-9.,]/g,'')})} inputMode="decimal" placeholder="0" aria-label={`Monto de ${paymentName(payment)}`}/></span>
        <span className="p-input"><RpDate value={payment.date} disabled={saving} onChange={event=>setPayment(index,{date:event.target.value})} aria-label={`Fecha de ${paymentName(payment)}`} placeholder="Fecha"/></span>
        <label className="p-importPaid"><input type="checkbox" checked={payment.paid} disabled={saving} onChange={event=>setPayment(index,{paid:event.target.checked})}/>Pagado</label>
        <button type="button" className="p-iconBtn" aria-label={`Quitar ${paymentName(payment)}`} disabled={saving} onClick={()=>setDraft(current=>({...current,payments:current.payments.filter((_,item)=>item!==index)}))}><Trash2 aria-hidden="true"/></button>
      </div>)}
      {draft.payments.length<MAX_PAYMENTS&&<button type="button" className="p-btn p-small p-importAdd" disabled={saving} onClick={()=>setDraft(current=>({...current,payments:[...current.payments,newPayment('otro','USD')]}))}><Plus className="p-i" aria-hidden="true"/> Agregar pago</button>}
    </div>
    <label className="p-check"><input type="checkbox" checked={draft.received} disabled={saving} onChange={event=>setDraft({...draft,received:event.target.checked})}/><span>Ya llegó la mercadería</span></label>
    <div className="p-importPreview"><span>Costo final por unidad</span><b className="p-mono">{draftTotals.unitUsd!==null?usdUnit(draftTotals.unitUsd):'—'}</b>{draftTotals.unitArs!==null&&<small>≈ {money(draftTotals.unitArs)}</small>}</div>
    <div className="p-cashAccActions">
      <button type="submit" className="p-btn p-primary" disabled={saving}>{saving?'Guardando…':editing==='new'?'Guardar importación':'Guardar cambios'}</button>
      {editing!=='new'&&imports&&(()=>{const item=imports.find(row=>row.id===editing);return item?<button type="button" className="p-btn p-small" disabled={saving} onClick={()=>void remove(item)}><Trash2 className="p-i" aria-hidden="true"/> Borrar</button>:null;})()}
      {message&&<span className="p-sub" role="status">{message}</span>}
    </div>
  </form>;

  return <>
    <div className="p-head"><div><div className="p-eyebrow">COMPRAS AL EXTERIOR</div><h1 data-i18n-group="">Tus <em>importaciones</em></h1><p>Cargá cada importación con sus pagos (seña, saldo, flete, impuestos) en dólares o en pesos. Rentia te dice cuánto te sale cada unidad puesta acá, lo usa como costo del producto y te avisa los pagos que vienen en el Cashflow.</p></div>
      {canManage&&editing===null&&<div className="p-actions"><button type="button" className="p-btn p-primary" onClick={()=>start('new')}><Plus className="p-i" aria-hidden="true"/> Nueva importación</button></div>}</div>
    {failed&&<div className="p-notice p-warning" role="alert"><div><b>No pudimos cargar tus importaciones</b><p>Recargá la página para intentar de nuevo.</p></div></div>}
    {!usdRate&&<div className="p-note">Sin cotización del dólar no podemos pasar los pagos en dólares a pesos. Revisá la cotización en Configuración.</div>}
    {notice&&<div className="p-note" role="status">{notice}</div>}
    {imports&&imports.length>0&&<div className="p-grid p-g3" style={{marginBottom:16}}>
      <div className="p-card p-kpi p-reveal"><small><span className="p-kpiLabel">En camino</span></small><b className="p-mono">{summary.onTheWay}</b><span className="p-sub">{summary.onTheWay===1?'importación sin llegar':'importaciones sin llegar'}</span></div>
      <div className="p-card p-kpi p-reveal" style={{'--i':1} as React.CSSProperties}><small><span className="p-kpiLabel">Falta pagar</span></small><b className="p-mono">{money(summary.pending)}</b><span className="p-sub">{summary.missingRate?'Sin los pagos en dólares (falta la cotización)':'Todos los pagos pendientes, en pesos'}</span></div>
      <div className="p-card p-kpi p-reveal" style={{'--i':2} as React.CSSProperties}><small><span className="p-kpiLabel">Próximo pago</span></small><b className="p-mono">{summary.next?paymentAmount(summary.next.payment,money):'—'}</b><span className={`p-sub ${summary.next&&overdue(summary.next.payment)?'p-neg':''}`}>{summary.next?`${paymentName(summary.next.payment)} de ${summary.next.item.name}${summary.next.payment.date?` · ${overdue(summary.next.payment)?'venció el ':''}${dateLabel(summary.next.payment.date)}`:''}`:'No hay pagos pendientes'}</span></div>
    </div>}
    {editing==='new'&&form}
    {imports&&!imports.length&&editing===null&&<div className="p-card p-importEmpty"><Ship aria-hidden="true"/><h3>Todavía no cargaste importaciones</h3><p className="p-sub">Por ejemplo: 1.800 unidades con una seña, el saldo al proveedor, el flete y los impuestos de aduana. Rentia calcula el costo final de cada unidad.</p>{canManage?<button type="button" className="p-btn p-primary" onClick={()=>start('new')}><Plus className="p-i" aria-hidden="true"/> Cargar mi primera importación</button>:<span className="p-sub">Las carga el propietario o un administrador.</span>}</div>}
    <div className="p-importList">{(imports||[]).map(item=>{
      if(editing===item.id)return <div key={item.id}>{form}</div>;
      const totals=importTotals(item,usdRate);
      const product=productLabel(item.variantId);
      const applied=item.appliedCost!==null&&totals.unitArs!==null&&Math.abs(item.appliedCost-totals.unitArs)<0.01;
      return <article className="p-card p-reveal p-importCard" key={item.id}>
        <div className="p-importTop">
          <div><div className="p-importTitle"><h3>{item.name}</h3><span className={`p-importStatus ${item.received?'p-done':''}`}>{item.received?<><Check aria-hidden="true"/>Recibida</>:<><Ship aria-hidden="true"/>En camino</>}</span></div><span className="p-sub">{item.units.toLocaleString('es-AR')} unidades{item.arrivalDate?` · ${item.received?'llegó el':'llega el'} ${dateLabel(item.arrivalDate)}`:''}{product?` · ${product}`:''}</span></div>
          <div className="p-importUnit"><small>Costo final por unidad</small><b className="p-mono">{totals.unitUsd!==null?usdUnit(totals.unitUsd):'—'}</b>{totals.unitArs!==null&&<small>≈ {money(totals.unitArs)}</small>}</div>
        </div>
        {item.payments.length>0?<ol className="p-importSteps">{item.payments.map((payment,index)=><li key={index} className={payment.paid?'p-paid':overdue(payment)?'p-late':undefined}><i aria-hidden="true">{payment.paid&&<Check/>}</i><span>{paymentName(payment)}{payment.paid?' · pagado':payment.date?<>{' · '}{overdue(payment)?'venció el ':''}{dateLabel(payment.date)}</>:''}</span><b className="p-mono">{paymentAmount(payment,money)}</b></li>)}</ol>
          :<p className="p-sub">Sin pagos cargados.</p>}
        <div className="p-importFoot">
          <span className="p-sub">Total {totals.totalArs!==null?money(totals.totalArs):'—'} · pagado {totals.paidCount} de {item.payments.length}{totals.pendingArs?` · falta ${money(totals.pendingArs)}`:''}</span>
          {canManage&&<span className="p-importTools">
            {item.variantId&&totals.unitArs!==null&&(applied?<span className="p-sub"><Check className="p-i" aria-hidden="true"/> Usado como costo del producto</span>:<button type="button" className="p-btn p-small p-primary" onClick={()=>void apply(item,Math.round(totals.unitArs!*100)/100)}><PackageOpen className="p-i" aria-hidden="true"/> Usar como costo del producto</button>)}
            <button type="button" className="p-btn p-small" onClick={()=>start(item.id)}><Pencil className="p-i" aria-hidden="true"/> Editar</button>
          </span>}
        </div>
      </article>;
    })}</div>
  </>;
}
