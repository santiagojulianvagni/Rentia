'use client';

import { useMemo, useState } from 'react';
import { averageCost, cents, costTargets } from '../../lib/import-cost';
import type { StockLink } from '../../lib/inventory-plan';
import type { CostMode, ImportRecord, LineCost } from '../../lib/imports';
import { today, type ImportProduct, type Money } from './import-shared';
import { ChannelLogo, count } from './product-parts';
import RpDate from './rp-date';

export type CostChoice={variantId:number;mode:CostMode;from:string|null;leftUnits:number;also:number[]};
const MODES:[CostMode,string,string][]=[['desde','Usar el costo nuevo','Las ventas de antes de esa fecha no cambian.'],['promedio','Promediar con lo que me quedaba','Mezcla el costo viejo y el nuevo según cuántas unidades hay de cada uno.'],['todas','Cambiarlo en todas las ventas','También cambia la ganancia de las ventas anteriores.']];

// Pasar el costo de la importación al producto: desde qué día vale y a qué publicaciones.
export default function ImportCost({item,line,cost,products,links,money,busy,error,onApply,onClose}:{item:ImportRecord;line:ImportRecord['lines'][number];cost:LineCost;products:ImportProduct[];links:StockLink[];money:Money;busy:boolean;error:string;onApply:(choice:CostChoice)=>void;onClose:()=>void}) {
  const id=line.variantId!,own=products.find(row=>row.variantId===id),used=item.applied[String(id)];
  const [mode,setMode]=useState<CostMode>(used?.mode||'desde'),[from,setFrom]=useState(used?.from||item.receivedOn||today());
  // Si la mercadería ya llegó y la tienda ya sumó las unidades al stock, lo que quedaba es la diferencia.
  const stock=own?.stock||0,[left,setLeft]=useState(String(item.received&&stock>=cost.good?stock-cost.good:stock));
  const others=useMemo(()=>costTargets(products.map(row=>({variant_id:row.variantId,provider:row.provider,stock:row.stock})),links,id).flatMap(target=>{const row=products.find(product=>product.variantId===target.variantId);return row?[{...target,row}]:[];}),[products,links,id]);
  const [skip,setSkip]=useState<number[]>([]);
  const units=Number(left.replace(/\D/g,''))||0,before=(used?.from&&own?.until?.day===used.from?own.until.cost:own?.cost)||0,next=cents(mode==='promedio'?averageCost({units,cost:before},{units:cost.good,cost:cost.unitArs!}):cost.unitArs!);
  const pending=item.payments.filter(payment=>!payment.paid&&payment.amount>0).length;
  return <div className="p-im-cost">
    <header><div><b>¿Desde cuándo usamos este costo?</b><small translate="no">{own?.name||line.name}</small></div><div className="p-im-swap"><span className="p-mono">{before>0?money(before):'Sin costo'}</span><i aria-hidden="true">→</i><b className="p-mono">{money(next)}</b></div></header>
    <div className="p-im-modes" role="radiogroup" aria-label="Cómo usar el costo">{MODES.map(([value,title,text])=><label key={value} className={mode===value?'is-on':undefined}><input type="radio" name={`modo-${item.id}-${id}`} checked={mode===value} disabled={busy} onChange={()=>setMode(value)}/><span><b>{title}</b><small>{text}</small></span></label>)}</div>
    <div className="p-im-when">
      {mode!=='todas'&&<label><small>Vale desde el</small><span className="p-input"><RpDate value={from} max={today()} disabled={busy} onChange={event=>setFrom(event.target.value)} aria-label="Desde qué día vale el costo"/></span></label>}
      {mode==='promedio'&&<label><small>Unidades que te quedaban</small><span className="p-input"><input value={left} inputMode="numeric" disabled={busy} onChange={event=>setLeft(event.target.value.replace(/[^0-9.]/g,''))} aria-label="Unidades que te quedaban de antes"/></span></label>}
      {mode==='promedio'&&<p>{before>0?`${count(units)} a ${money(before)} y ${count(cost.good)} a ${money(cost.unitArs!)}: en promedio, ${money(next)}.`:'El producto no tenía costo: se usa el nuevo.'}</p>}
    </div>
    {others.length>0&&<div className="p-im-also"><small>También en las publicaciones que salen de este stock:</small><ul>{others.map(({row,units:uses})=><li key={row.variantId}><label><input type="checkbox" checked={!skip.includes(row.variantId)} disabled={busy} onChange={event=>setSkip(list=>event.target.checked?list.filter(value=>value!==row.variantId):[...list,row.variantId])}/><ChannelLogo provider={row.provider}/><span translate="no">{row.name}</span></label><span className="p-mono">{row.cost>0?money(row.cost):'—'} → <b>{money(next*uses)}</b></span></li>)}</ul></div>}
    {pending>0&&<p className="p-im-warn">{pending===1?'Falta 1 pago: si cambia el dólar, el costo se mueve un poco. Si pasa, te lo mostramos acá para que lo actualices.':`Faltan ${pending} pagos: si cambia el dólar, el costo se mueve un poco. Si pasa, te lo mostramos acá para que lo actualices.`}</p>}
    <div className="p-cashAccActions"><button type="button" className="p-btn p-primary" disabled={busy||mode!=='todas'&&!from} onClick={()=>onApply({variantId:id,mode,from:mode==='todas'?null:from,leftUnits:units,also:others.filter(({row})=>!skip.includes(row.variantId)).map(({row})=>row.variantId)})}>{busy?'Guardando…':'Usar este costo'}</button><button type="button" className="p-btn p-small" disabled={busy} onClick={onClose}>Cancelar</button>{error&&<span className="p-sub p-im-error" role="alert">{error}</span>}</div>
  </div>;
}
