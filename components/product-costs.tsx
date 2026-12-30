'use client';

import { useMemo, useState } from 'react';
import { ArchiveRestore, FileSpreadsheet, Percent, Search } from 'lucide-react';
import CostImport from './panel/cost-import';
import CostProduct, { type CostTools } from './panel/cost-row';
import CostRaise from './panel/cost-raise';
import { ProductPhoto } from './panel/product-parts';
import RpDate from './panel/rp-date';
import { archivedProducts, costGroups, costParts, costsAfter, leftOf, raisedDraft, readDraft, storedCost, type CostDraft } from '../lib/cost-list';
import { costInputEdit } from '../lib/amount-input';
import { isStaleCost } from '../lib/data-quality';
import type { StockLink } from '../lib/inventory-plan';
import { argentinaDay } from '../lib/local-date';
import { comboQuestions, packSuggestions } from '../lib/stock-packs';
import '../app/panel/area-costos.css';

export type ProductCostRow={product_id:number;rentia_archived:number;variant_id:number;provider:string;external_variant_id:string;variant_name?:string|null;sku:string|null;price:number;store_cost:number;manual_cost:number|null;cost_usd?:number|null;manual_cost_updated_at?:string|null;cost_since?:string|null;cost_before?:number|null;cost_history?:Array<{until:string;cost:number}>|null;effective_cost:number;stock:number|null;stock_places?:unknown;product_name:string;image_url:string|null;cost_source:'manual'|'tiendanube'|'mismo_sku'|'sin_costo'};
type Filter='todos'|'sincosto'|'revisar'|'poco'|'archivados';
type When='hoy'|'fecha'|'siempre';
type Props={rows:ProductCostRow[];links:StockLink[];sold:Map<number,number>;period:string;draft:CostDraft;onDraft:(draft:CostDraft)=>void;onSaved:()=>Promise<unknown>;canManage:boolean;money:(value:number)=>string;usdRate:number|null;onNavigate:(section:string)=>void;initialFilter?:string};
const FIRST=40;
const NO_ANSWER='No pudimos guardar los costos: fijate si tenés internet y probá de nuevo. Lo que escribiste sigue acá.';

export default function ProductCosts({rows,links,sold,period,draft,onDraft,onSaved,canManage,money,usdRate,onNavigate,initialFilter}:Props) {
  const [query,setQuery]=useState(''),[filter,setFilter]=useState<Filter>(initialFilter==='sincosto'?'sincosto':initialFilter==='viejos'?'revisar':'todos'),[shown,setShown]=useState(FIRST);
  const [panel,setPanel]=useState<''|'excel'|'porcentaje'>(''),[busy,setBusy]=useState(false),[message,setMessage]=useState<{text:string;bad?:boolean;undo?:{ids:number[];archived:boolean}}|null>(null);
  const [when,setWhen]=useState<When>('hoy'),[from,setFrom]=useState('');
  const today=argentinaDay(new Date().toISOString());

  const active=useMemo(()=>rows.filter(row=>!row.rentia_archived),[rows]);
  const parts=useMemo(()=>costParts(active,links),[active,links]),groups=useMemo(()=>costGroups(rows,links,sold),[rows,links,sold]);
  const {read,after}=useMemo(()=>{const result=readDraft(active,draft,usdRate);return {read:result,after:costsAfter(active,links,result.edits)};},[active,links,draft,usdRate]);
  const packRows=useMemo(()=>active.map(row=>({...row,units_sold:sold.get(row.variant_id)||0})),[active,sold]);
  const combos=useMemo(()=>new Set(comboQuestions(packRows,links).map(row=>row.product_id)),[packRows,links]);
  const alike=useMemo(()=>packSuggestions(packRows,links).reduce((sum,group)=>sum+group.items.length,0),[packRows,links]);
  const archived=useMemo(()=>archivedProducts(rows),[rows]);
  // Con los costos guardados: así un producto no se va de la lista mientras se escribe.
  const low=useMemo(()=>new Set(groups.filter(group=>[...group.options,...group.follows.map(item=>item.row)].some(row=>{const left=leftOf(Number(row.price),Number(row.effective_cost));return left&&left.state!=='bien';})).map(group=>group.id)),[groups]);
  const lists={todos:groups,sincosto:groups.filter(group=>group.missing),revisar:groups.filter(group=>group.stale),poco:groups.filter(group=>low.has(group.id))};
  const needle=query.trim().toLowerCase(),matches=(text:string)=>text.toLowerCase().includes(needle);
  const list=filter==='archivados'?[]:lists[filter].filter(group=>matches([group.name,...group.options.map(row=>`${row.sku||''} ${row.variant_name||''}`),...group.follows.map(item=>`${item.row.product_name} ${item.row.sku||''}`)].join(' ')));
  const hidden=archived.filter(row=>matches(`${row.product_name} ${row.sku||''}`));

  // Lo que cambia al guardar: lo escrito y lo que sale de eso.
  const edited=read.edits.length,moved=active.filter(row=>!read.edits.some(edit=>edit.variantId===row.variant_id)&&Math.abs((after.get(row.variant_id)||0)-Number(row.effective_cost))>=.01).length;
  const before=new Map(active.map(row=>[row.variant_id,Number(row.effective_cost)||0])),asks=read.edits.some(edit=>before.get(edit.variantId)!>0&&Math.abs(before.get(edit.variantId)!-(after.get(edit.variantId)||0))>=.01);
  const pending=edited>0||read.invalid.length>0;

  function change(ids:number[],entry:{text:string;usd:boolean}|null) {
    const next={...draft},byId=new Map(active.map(row=>[row.variant_id,row]));
    for(const id of ids) {
      const row=byId.get(id)!,saved=storedCost(row),same=entry&&entry.usd===saved.usd&&(entry.text===saved.text||entry.text!==''&&row.manual_cost===null&&!entry.usd&&entry.text===costInputEdit(Number(row.effective_cost)));
      if(!entry||same)delete next[id];else next[id]=entry;
    }
    setMessage(null);onDraft(next);
  }
  async function send(body:{updates:Array<{variantId:number;manualCost:number|null;usd?:number}>;from?:string|null;forget?:boolean},done:string) {
    setBusy(true);setMessage(null);
    try {
      const response=await fetch('/api/costs/products',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      if(!response.ok) {
        const {error}=await response.json().catch(()=>({error:''})) as {error?:string};
        setMessage({bad:true,text:error==='rate_unavailable'?'No pudimos ver a cuánto está el dólar. Probá de nuevo en unos minutos o cargá esos costos en pesos.':error==='cost_from_future'?'La fecha no puede ser futura.':NO_ANSWER});return false;
      }
      // Ya está guardado: si la lista no se actualiza, no es un error de guardado.
      await onSaved().catch(()=>undefined);setMessage({text:done});return true;
    }catch{setMessage({bad:true,text:NO_ANSWER});return false;}
    finally{setBusy(false);}
  }
  async function save() {
    if(!canManage||busy)return;
    if(read.invalid.length){setMessage({bad:true,text:'Hay un costo que no se entiende: escribilo como 7.000 o 7000,50.'});return;}
    const start=!asks||when==='siempre'?null:when==='hoy'?today:from;
    if(asks&&when==='fecha'&&!from){setMessage({bad:true,text:'Elegí desde qué día valen los costos nuevos.'});return;}
    const saved=await send({updates:read.edits.map(edit=>({variantId:edit.variantId,manualCost:edit.cost,...(edit.usd?{usd:edit.usd}:{})})),from:start},!start?'Costos guardados. Ya recalculamos tus ventas.':start===today?'Costos guardados. Valen desde hoy: las ventas de antes conservan el suyo.':`Costos guardados. Valen desde el ${start.split('-').reverse().join('/')}: las ventas de antes conservan el suyo.`);
    if(saved){onDraft({});setWhen('hoy');setFrom('');}
  }
  const review=(list:ProductCostRow[])=>send({updates:list.map(row=>({variantId:row.variant_id,manualCost:row.manual_cost}))},'Listo: te volvemos a avisar en 3 meses.');
  const forget=(list:ProductCostRow[])=>send({updates:list.map(row=>({variantId:row.variant_id,manualCost:row.manual_cost??Number(row.effective_cost)})),from:null,forget:true},'Listo: todas las ventas usan el costo de hoy.');
  async function archive(ids:number[],value:boolean,text:string,undo=true) {
    if(busy||!canManage)return;
    setBusy(true);setMessage(null);
    try {
      for(const productId of ids){const response=await fetch('/api/products/archive',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({productId,archived:value})});if(!response.ok)throw new Error();}
      if(value)onDraft(Object.fromEntries(Object.entries(draft).filter(([id])=>!rows.some(row=>row.variant_id===Number(id)&&ids.includes(row.product_id)))));
      await onSaved().catch(()=>undefined);setMessage({text,...(undo?{undo:{ids,archived:!value}}:{})});
    }catch{await onSaved().catch(()=>undefined);setMessage({bad:true,text:'No pudimos hacer el cambio. Probá de nuevo en unos minutos.'});}
    finally{setBusy(false);}
  }
  function raise(ids:number[],percent:number) {
    const chosen=new Set(ids),next={...draft};
    for(const row of active)if(chosen.has(row.variant_id)&&!parts.has(row.variant_id)&&row.effective_cost>0)next[row.variant_id]=raisedDraft(row,percent);
    onDraft(next);setPanel('');setMessage(null);
  }
  function takeFile(updates:Array<{variantId:number;cost:number}>) {
    onDraft({...draft,...Object.fromEntries(updates.map(({variantId,cost})=>[variantId,{text:costInputEdit(cost),usd:false}]))});setPanel('');setMessage(null);
  }

  const tools:CostTools={draft,after,parts,invalid:new Set(read.invalid),rate:usdRate,canManage,busy,change,money};
  const stale=active.filter(row=>isStaleCost(row)),tabs:[Filter,string,number][]=[['todos','Todos',groups.length],['sincosto','Sin costo',lists.sincosto.length],['revisar','Para revisar',lists.revisar.length],['poco','Te queda poco',lists.poco.length],['archivados','Archivados',archived.length]];
  // La planilla y el porcentaje van sobre los productos con costo propio: los packs y las publicaciones los siguen.
  const priced=groups.map(group=>({...group,options:group.options.filter(row=>!parts.has(row.variant_id)&&row.effective_cost>0)})).filter(group=>group.options.length);
  const sheet=groups.flatMap(group=>group.options.filter(row=>!parts.has(row.variant_id)||!(row.effective_cost>0)).map(row=>({...row,option:group.options.length>1?row.variant_name||null:null})));

  return <section className="p-costs">
    <div className="p-head"><div><div className="p-eyebrow">COSTO DE PRODUCTOS</div><h1>Costos <em>de tus productos</em></h1><p>Cuánto te sale cada producto. Con eso calculamos tu ganancia real.</p></div>{canManage&&<div className="p-actions"><button type="button" className="p-btn" onClick={()=>setPanel(value=>value==='porcentaje'?'':'porcentaje')} disabled={!priced.length} aria-expanded={panel==='porcentaje'}><Percent className="p-i" aria-hidden="true"/>Subir por porcentaje</button><button type="button" className="p-btn" onClick={()=>setPanel(value=>value==='excel'?'':'excel')} disabled={!active.length} aria-expanded={panel==='excel'}><FileSpreadsheet className="p-i" aria-hidden="true"/>Subir desde Excel</button></div>}</div>
    {panel==='excel'&&<CostImport catalog={active} sheet={sheet} money={money} onClose={()=>setPanel('')} onApply={takeFile}/>}
    {panel==='porcentaje'&&<CostRaise groups={priced} money={money} onClose={()=>setPanel('')} onApply={raise}/>}
    {alike>0&&canManage&&<div className="p-note p-co-note"><span>{alike===1?'1 publicación parece ser un producto que ya tenés. Si lo confirmás, su costo se carga una sola vez.':`${alike} publicaciones parecen ser productos que ya tenés. Si lo confirmás, su costo se carga una sola vez.`}</span><button type="button" className="p-btn p-small" onClick={()=>onNavigate('inventario:packs')}>Revisarlas</button></div>}
    {filter==='revisar'&&lists.revisar.length>0&&canManage&&<div className="p-note p-warn p-co-note"><span>{lists.revisar.length===1?'1 producto tiene un costo de hace más de 3 meses. ¿Sigue igual?':`${lists.revisar.length} productos tienen un costo de hace más de 3 meses. ¿Siguen igual?`}</span><button type="button" className="p-btn p-small" disabled={busy||pending} onClick={()=>void review(stale)}>Siguen todos igual</button></div>}
    <div className="p-toolbar"><div className="p-tabs" aria-label="Qué productos ver">{tabs.filter(([key,,total])=>key==='todos'||total>0||filter===key).map(([key,label,total])=><button type="button" key={key} className={filter===key?'p-on':''} aria-pressed={filter===key} onClick={()=>{setFilter(key);setShown(FIRST);}}><span>{label}</span> <b>{total}</b></button>)}</div><label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>{setQuery(event.target.value);setShown(FIRST);}} placeholder="Producto o SKU" aria-label="Buscar producto o SKU"/></label></div>
    {message&&<div className={`p-note p-co-note ${message.bad?'p-warn':''}`} role="status"><span>{message.text}</span>{message.undo&&<button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void archive(message.undo!.ids,message.undo!.archived,message.undo!.archived?'Listo, quedó archivado.':'Listo, volvió a la lista.',false)}>Deshacer</button>}</div>}
    {filter==='archivados'?<div className="p-card p-co-list">{hidden.map(row=><div className="p-co-archived" key={row.product_id}><ProductPhoto src={row.image_url}/><b translate="no">{row.product_name}</b>{canManage&&<button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void archive([row.product_id],false,'Listo, volvió a la lista.')}><ArchiveRestore className="p-i" aria-hidden="true"/>Volver a mostrar</button>}</div>)}{!hidden.length&&<p className="p-empty">{needle?'No encontramos productos con esa búsqueda.':'No tenés productos archivados.'}</p>}</div>
      :<div className="p-card p-co-list">
        <div className="p-co-head" aria-hidden="true"><span>Producto</span><span>Precio</span><span>Costo</span><span>Te queda</span></div>
        {list.slice(0,shown).map(group=><CostProduct key={group.id} group={group} tools={tools} combo={combos.has(group.id)} review={filter==='revisar'} onNavigate={onNavigate}
          onReview={()=>void review([...group.options,...group.follows.map(item=>item.row)].filter(row=>isStaleCost(row)))} onForget={options=>void forget(options)}
          onArchive={()=>void archive([...new Set([group.id,...group.follows.map(item=>item.row.product_id)])],true,'Archivado. Sus ventas quedan como estaban.')}/>)}
        {!list.length&&<p className="p-empty">{needle?'No encontramos productos con esa búsqueda.':filter==='sincosto'?'Todos tus productos tienen su costo.':filter==='revisar'?'Ningún costo tiene más de 3 meses.':filter==='poco'?'Todos tus productos dejan una buena diferencia.':'Todavía no hay productos. Aparecen al conectar tu tienda.'}</p>}
        {list.length>shown&&<button type="button" className="p-btn p-small p-co-more" onClick={()=>setShown(value=>value+100)}>{`Ver más (quedan ${list.length-shown})`}</button>}
      </div>}
    {filter!=='archivados'&&list.length>0&&<p className="p-co-legend"><span>«Te queda» es el precio menos el costo, antes de la comisión, el envío y la publicidad.</span> <span>{filter==='todos'?`Primero, los que no tienen costo; después, los más vendidos (${period}).`:`Primero, los más vendidos (${period}).`}</span></p>}
    {pending&&canManage&&<div className="p-saveBar p-co-save"><div><b>{edited===1?'1 costo sin guardar':`${edited} costos sin guardar`}</b><small>{moved?moved===1?'También cambia 1 publicación que sale de ellos.':`También cambian ${moved} publicaciones que salen de ellos.`:'Al guardar recalculamos tu ganancia.'}</small></div>
      {asks&&<div className="p-co-when"><span>¿Desde cuándo valen?</span><div className="p-seg" role="group" aria-label="Desde cuándo valen">{([['hoy','Desde hoy'],['fecha','Desde otro día'],['siempre','Siempre fue este']] as const).map(([key,label])=><button type="button" key={key} className={when===key?'p-on':''} aria-pressed={when===key} onClick={()=>setWhen(key)}>{label}</button>)}</div>{when==='fecha'&&<span className="p-input"><RpDate value={from} onChange={event=>setFrom(event.target.value)} max={today} aria-label="Desde qué día"/></span>}<small>{when==='siempre'?'Cambian también las ventas viejas.':'Las ventas de antes conservan el costo que tenían.'}</small></div>}
      <div className="p-actions"><button type="button" className="p-btn p-ghost" disabled={busy} onClick={()=>{onDraft({});setMessage(null);}}>Descartar</button><button type="button" className="p-btn p-primary" onClick={()=>void save()} disabled={busy}>{busy?'Guardando…':'Guardar'}</button></div></div>}
  </section>;
}
