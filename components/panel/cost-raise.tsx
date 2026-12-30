'use client';

import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { ProductPhoto, count } from './product-parts';
import type { ProductCostRow } from '../product-costs';
import { parsePercent } from '../../lib/amount-input';
import type { CostGroup } from '../../lib/cost-list';

// «Mi proveedor subió 8 %»: se eligen los productos, se ve el antes y el después y pasa a la lista sin guardar.
export default function CostRaise({groups,money,onApply,onClose}:{groups:CostGroup<ProductCostRow>[];money:(value:number)=>string;onApply:(ids:number[],percent:number)=>void;onClose:()=>void}) {
  const [text,setText]=useState(''),[query,setQuery]=useState(''),[off,setOff]=useState<Set<number>>(()=>new Set(groups.map(group=>group.id)));
  const percent=parsePercent(text),valid=text.trim()!==''&&Number.isFinite(percent)&&percent!==0&&percent>-100&&percent<=1000;
  const found=groups.filter(group=>`${group.name} ${group.options.map(row=>row.sku||'').join(' ')}`.toLowerCase().includes(query.trim().toLowerCase())),chosen=groups.filter(group=>!off.has(group.id));
  const allOn=found.length>0&&found.every(group=>!off.has(group.id));
  const toggle=(ids:number[],on:boolean)=>setOff(current=>{const next=new Set(current);for(const id of ids)if(on)next.delete(id);else next.add(id);return next;});
  const range=(group:CostGroup<ProductCostRow>,factor=1)=>{const costs=group.options.map(row=>row.effective_cost*factor),low=Math.min(...costs),high=Math.max(...costs);return high-low<.01?money(low):`${money(low)} – ${money(high)}`;};
  return <div className="p-card p-reveal p-co-raise">
    <div className="p-cardHead"><div><span className="p-eyebrowS">CAMBIAR VARIOS JUNTOS</span><h3>Subir por porcentaje</h3><span className="p-sub">Cuando tu proveedor aumenta: escribí cuánto y elegí a qué productos. Los packs cambian solos.</span></div><button type="button" className="p-iconBtn" onClick={onClose} aria-label="Cerrar"><X className="p-i" aria-hidden="true"/></button></div>
    <div className="p-co-raiseTop"><label className="p-field"><span className="p-fieldLabel">Cuánto cambió</span><span className="p-input"><input value={text} onChange={event=>setText(event.target.value)} inputMode="decimal" placeholder="8" aria-label="Porcentaje de aumento"/><span>%</span></span></label>
      <label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Producto o SKU" aria-label="Buscar producto o SKU"/></label>
      <button type="button" className="p-btn p-small" disabled={!found.length} onClick={()=>toggle(found.map(group=>group.id),!allOn)}>{allOn?'Sacar todos':'Elegir todos'}</button></div>
    <small className="p-sub">Si bajó, escribilo con el signo menos: -5.</small>
    <ul className="p-co-raiseList">{found.slice(0,200).map(group=>{const on=!off.has(group.id);return <li key={group.id}><label><input type="checkbox" checked={on} onChange={()=>toggle([group.id],!on)}/><ProductPhoto src={group.options[0].image_url}/><b translate="no">{group.name}</b><span className="p-mono">{range(group)}{on&&valid&&<> → <strong>{range(group,1+percent/100)}</strong></>}</span></label></li>;})}{!found.length&&<li className="p-empty">No encontramos productos con esa búsqueda.</li>}</ul>
    {found.length>200&&<small className="p-sub">{`Mostramos 200 de ${count(found.length)}. Buscá para achicar la lista.`}</small>}
    <div className="p-co-raiseFoot"><button type="button" className="p-btn p-primary" disabled={!valid||!chosen.length} onClick={()=>onApply(chosen.flatMap(group=>group.options.map(row=>row.variant_id)),percent)}>{chosen.length===1?'Aplicar a 1 producto':`Aplicar a ${chosen.length} productos`}</button><small>Todavía no se guarda: los ves en la lista y elegís desde cuándo valen.</small></div>
  </div>;
}
