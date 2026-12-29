'use client';

import { useMemo, useRef, useState } from 'react';
import { ArrowRight, Plus, X } from 'lucide-react';
import RpSelect from './rp-select';
import Stepper from './stepper';
import type { StockLink } from '../../lib/inventory-plan';
import { MAX_COMBO_PARTS, comboList, comboQuestions, makesLoop, mergeLinkedStock, packSuggestions, type PackGroup, type PackReason, type PackRow } from '../../lib/stock-packs';
import { useMoney, useSeesProfit } from '../../app/panel/shared';

// Inventario · Combos y packs: productos que se venden aparte pero salen del mismo stock. Rentia pregunta
// lo que parece repetido, y la tienda confirma o arma sus combos. Las cuentas están en lib/stock-packs.
const LOGOS:Record<string,string>={mercadolibre:'/brands/mercado-libre-icon.png',tiendanube:'/brands/tiendanube-icon.png',shopify:'/brands/shopify.svg'};
const num=(value:number)=>Math.round(value).toLocaleString('es-AR');
const REASONS:Record<PackReason,string>={sku:'Mismo SKU',nombre:'Nombre muy parecido',costo:'Cuesta lo mismo por unidad',pack:'Es un pack de este producto'};
const stockValue=(rows:PackRow[],links:StockLink[])=>mergeLinkedStock(rows,links).reduce((sum,row)=>sum+Math.max(0,Number(row.stock)||0)*Math.max(0,row.effective_cost||0),0);
const pairKey=(row:number,base:number)=>`${row}:${base}`;

const Logo=({provider}:{provider:string})=><img className="p-op-packLogo" src={LOGOS[provider]||'/brands/local.svg'} alt=""/>;
const optionLabel=(row:PackRow)=>`${row.product_name}${row.sku?` · ${row.sku}`:''}${row.provider==='mercadolibre'?' · Mercado Libre':''}`;

type Draft={variantId:number|null;parts:Array<{variantId:number|null;units:number}>;editing:boolean};
type Props={rows:PackRow[];links:StockLink[];canManage:boolean;onLinks:(links:StockLink[])=>void};

export default function StockPacks({rows,links,canManage,onLinks}:Props) {
  const money=useMoney();
  // Lo que la tienda destilda o corrige antes de confirmar.
  const [off,setOff]=useState<Set<string>>(new Set());
  const [units,setUnits]=useState<Record<string,number>>({});
  const [draft,setDraft]=useState<Draft|null>(null);
  const [busy,setBusy]=useState<string|null>(null);
  const [failed,setFailed]=useState<{key:string;text:string}|null>(null);
  const groups=useMemo(()=>packSuggestions(rows,links),[rows,links]);
  const questions=useMemo(()=>comboQuestions(rows,links),[rows,links]);
  const form=useRef<HTMLDivElement>(null);
  const profit=useSeesProfit(),combos=useMemo(()=>comboList(rows,links),[rows,links]);
  const unitsOf=(row:number,base:number,suggested:number)=>units[pairKey(row,base)]??suggested;
  const answers=(group:PackGroup<PackRow>,yes:boolean):StockLink[]=>group.items.map(item=>{const same=yes&&!off.has(pairKey(item.row.variant_id,group.base.variant_id));return {meliVariantId:item.row.variant_id,storeVariantId:group.base.variant_id,same,units:same?unitsOf(item.row.variant_id,group.base.variant_id,item.units):1};});
  const now=stockValue(rows,links),after=groups.length?stockValue(rows,[...links,...groups.flatMap(group=>answers(group,true))]):now;

  async function save(key:string,method:'POST'|'PUT',body:unknown) {
    setBusy(key);setFailed(null);
    try {
      const response=await fetch('/api/products/stock-links',{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      const data=await response.json().catch(()=>null) as {links?:StockLink[];error?:string}|null;
      if(!response.ok||!data?.links){setFailed({key,text:data?.error==='stock_loop'?'Un combo no puede salir de sí mismo. Revisá los productos que lleva.':data?.error==='too_many_links'?'Llegaste al máximo de productos vinculados.':'No se pudo guardar. Probá de nuevo.'});return false;}
      onLinks(data.links);return true;
    } catch {setFailed({key,text:'No se pudo guardar. Probá de nuevo.'});return false;}
    finally {setBusy(null);}
  }
  const error=(key:string)=>failed?.key===key&&<small className="p-op-payError" role="alert">{failed.text}</small>;

  const byName=useMemo(()=>[...rows].sort((a,b)=>a.product_name.localeCompare(b.product_name,'es')),[rows]);
  const comboIds=new Set(combos.map(combo=>combo.row.variant_id));
  const ready=draft&&draft.variantId!==null&&draft.parts.length>0&&draft.parts.every(part=>part.variantId!==null);
  const draftRow=draft?rows.find(row=>row.variant_id===draft.variantId)||null:null;
  // El costo y cuántos se pueden armar, mientras se elige.
  const preview=ready?comboList(rows,[...links.filter(link=>!(link.meliVariantId===draft.variantId&&link.same)),...draft.parts.map(part=>({meliVariantId:draft.variantId!,storeVariantId:part.variantId!,same:true,units:part.units}))]).find(combo=>combo.row.variant_id===draft.variantId)||null:null;
  const setPart=(index:number,change:Partial<Draft['parts'][number]>)=>setDraft(current=>current&&{...current,parts:current.parts.map((part,at)=>at===index?{...part,...change}:part)});
  const partOptions=(index:number)=>draft?byName.filter(row=>row.variant_id!==draft.variantId&&!draft.parts.some((part,at)=>at!==index&&part.variantId===row.variant_id)&&(draft.variantId===null||!makesLoop(links,draft.variantId,[row.variant_id]))):[];
  async function saveDraft() {
    if(!draft||!ready)return;
    if(await save('combo','PUT',{variantId:draft.variantId,parts:draft.parts}))setDraft(null);
  }

  return <>
    {groups.length>0&&<div className="p-card p-op-packFlow p-reveal">
      <div><small>Hoy Rentia cuenta</small><b className="p-mono">{money(now)}</b></div><ArrowRight aria-hidden="true"/>
      <div><small>Puede estar repetido</small><b className="p-mono" style={{color:'var(--amber)'}}>{money(now-after)}</b></div><ArrowRight aria-hidden="true"/>
      <div><small>Tu stock, si confirmás lo de abajo</small><b className="p-mono" style={{color:'var(--cyan)'}}>{money(after)}</b></div>
    </div>}
    {groups.map((group,index)=>{
      const key=`grupo:${group.base.variant_id}`,packs=group.items.filter(item=>item.units>1),chosen=group.items.filter(item=>!off.has(pairKey(item.row.variant_id,group.base.variant_id)));
      const sold=(group.base.units_sold||0)+chosen.reduce((sum,item)=>sum+(item.row.units_sold||0)*unitsOf(item.row.variant_id,group.base.variant_id,item.units),0);
      const biggest=Math.max(1,...chosen.map(item=>unitsOf(item.row.variant_id,group.base.variant_id,item.units)));
      return <div className="p-card p-op-packGroup p-reveal" key={key}>
        <span className="p-eyebrowS">{`PARA REVISAR · ${index+1} DE ${groups.length}`}</span>
        <h3>{packs.length?'¿Estos packs salen del mismo stock?':group.items.length>1?'¿Es el mismo producto publicado varias veces?':'¿Es el mismo producto?'}</h3>
        <p className="p-sub">{packs.length?'Si es así, se cuentan una sola vez y cada pack vendido suma las unidades que lleva. Destildá los que ya tengas armados aparte.':'Si es así, se cuenta una sola vez y las ventas de todas las publicaciones suman juntas. Destildá las que sean otro producto.'}</p>
        <div className="p-op-packBase"><Logo provider={group.base.provider}/><div><b>{group.base.product_name}</b><small>{group.base.effective_cost>0?`Producto suelto · ${money(group.base.effective_cost)} cada uno`:'Producto suelto · sin costo cargado'}</small></div><b className="p-mono">{`${num(group.base.stock||0)} u.`}</b></div>
        {group.items.map(item=>{const pair=pairKey(item.row.variant_id,group.base.variant_id),on=!off.has(pair),value=unitsOf(item.row.variant_id,group.base.variant_id,item.units);return <div className={`p-op-packRow ${on?'':'is-off'}`} key={pair}>
          <input type="checkbox" checked={on} disabled={!canManage||busy===key} onChange={()=>setOff(current=>{const next=new Set(current);if(next.has(pair))next.delete(pair);else next.add(pair);return next;})} aria-label={`Sale del mismo stock: ${item.row.product_name}`}/>
          <Logo provider={item.row.provider}/>
          <div className="p-op-packName"><span>{item.row.product_name}</span><small>{REASONS[item.reason]}</small></div>
          <div className="p-op-packUses"><span>usa</span><Stepper value={value} onChange={next=>setUnits(current=>({...current,[pair]:next}))} label={`Unidades que usa ${item.row.product_name}`} disabled={!canManage||!on||busy===key}/><span>{value===1?'unidad':'unidades'}</span></div>
          <div className="p-op-packStock"><span className={`p-mono ${on?'is-out':''}`}>{`${num(item.row.stock||0)} u.`}</span><span className={`p-mono ${on?'is-out':''}`}>{money(item.value)}</span></div>
        </div>;})}
        <div className="p-note p-op-packNote">{biggest>1&&<span>{`Con ${num(group.base.stock||0)} unidades podés armar ${num(Math.floor((group.base.stock||0)/biggest))} packs de ${biggest}.`}</span>} <span>{sold===1?'Contando todo junto, vendiste 1 unidad en 30 días.':`Contando todo junto, vendiste ${num(sold)} unidades en 30 días.`}</span></div>
        {canManage?<div className="p-op-dupActions"><button type="button" className="p-btn p-small p-primary" disabled={busy===key||!chosen.length} onClick={()=>void save(key,'POST',{links:answers(group,true)})}>{group.items.length===1?'Sí, es el mismo stock':'Sí, salen del mismo stock'}</button><button type="button" className="p-btn p-small p-ghost" disabled={busy===key} onClick={()=>void save(key,'POST',{links:answers(group,false)})}>{group.items.length===1?'No, son distintos':'No, son todos distintos'}</button>{error(key)}</div>
        :<small className="p-sub">Lo puede confirmar el dueño o un administrador de la tienda.</small>}
      </div>;
    })}

    {questions.length>0&&<div className="p-card p-op-packGroup p-reveal">
      <span className="p-eyebrowS">PARA REVISAR</span>
      <h3>{questions.length===1?'¿Este producto se arma con otros?':'¿Estos productos se arman con otros?'}</h3>
      <p className="p-sub">Por el nombre parecen combos. Si lo armás cuando te lo compran, decinos qué lleva: así su stock no se cuenta dos veces. Si ya lo tenés armado en cajas, es un producto aparte.</p>
      {questions.slice(0,5).map(row=>{const key=`combo:${row.variant_id}`;return <div className="p-op-comboRow p-iv-question" key={row.variant_id}>
        <Logo provider={row.provider}/>
        <div className="p-op-packName"><span translate="no">{row.product_name}</span><small>{row.effective_cost>0?`${num(row.stock||0)} en stock · ${money((row.stock||0)*row.effective_cost)}`:`${num(row.stock||0)} en stock`}</small></div>
        {canManage&&<div className="p-op-dupActions"><button type="button" className="p-btn p-small" onClick={()=>{setFailed(null);setDraft({variantId:row.variant_id,parts:[{variantId:null,units:1}],editing:true});window.setTimeout(()=>form.current?.scrollIntoView({block:'center'}),60);}}>Decir qué lleva</button><button type="button" className="p-btn p-small p-ghost" disabled={busy===key} onClick={()=>void save(key,'POST',{links:[{meliVariantId:row.variant_id,storeVariantId:row.variant_id,same:false,units:1}]})}>Es un producto aparte</button></div>}
        {error(key)}
      </div>;})}
      {questions.length>5&&<p className="p-sub">{`Después te preguntamos por ${questions.length-5} más.`}</p>}
      {!canManage&&<small className="p-sub">Lo puede confirmar el dueño o un administrador de la tienda.</small>}
    </div>}

    <div className="p-card p-op-packGroup p-reveal" ref={form}>
      <div className="p-op-packHead"><div><span className="p-eyebrowS">TUS COMBOS Y PACKS</span><h3>{combos.length?'Lo que sale del stock de otro producto':'Todavía no armaste ninguno'}</h3><p className="p-sub">{profit?'Elegí un producto que vendas en combo y contanos qué lleva. Rentia calcula cuánto te cuesta y cuántos podés armar.':'Elegí un producto que vendas en combo y contanos qué lleva. Rentia calcula cuántos podés armar.'}</p></div>
        {canManage&&!draft&&<button type="button" className="p-btn p-small" onClick={()=>{setFailed(null);setDraft({variantId:null,parts:[{variantId:null,units:1}],editing:false});}}><Plus className="p-i" aria-hidden="true"/>Armar un combo</button>}</div>
      {draft&&<div className="p-op-comboForm">
        <label><span>Combo o pack</span>{draft.editing?<b>{draftRow?.product_name}</b>:<span className="p-input"><RpSelect value={draft.variantId===null?'':String(draft.variantId)} onChange={event=>setDraft(current=>current&&{...current,variantId:Number(event.target.value)||null,parts:current.parts.map(part=>part.variantId===Number(event.target.value)?{...part,variantId:null}:part)})} aria-label="Combo o pack"><option value="" disabled>Elegí el producto</option>{byName.filter(row=>!comboIds.has(row.variant_id)).map(row=><option key={row.variant_id} value={String(row.variant_id)}>{optionLabel(row)}</option>)}</RpSelect></span>}</label>
        <span className="p-op-comboLabel">Qué lleva</span>
        {draft.parts.map((part,index)=><div className="p-op-comboPart" key={index}>
          <Stepper value={part.units} onChange={value=>setPart(index,{units:value})} label="Unidades de este producto"/>
          <span className="p-input"><RpSelect value={part.variantId===null?'':String(part.variantId)} onChange={event=>setPart(index,{variantId:Number(event.target.value)||null})} aria-label="Producto que lleva"><option value="" disabled>Elegí el producto</option>{partOptions(index).map(row=><option key={row.variant_id} value={String(row.variant_id)}>{optionLabel(row)}</option>)}</RpSelect></span>
          {draft.parts.length>1&&<button type="button" className="p-op-iconBtn" onClick={()=>setDraft(current=>current&&{...current,parts:current.parts.filter((_,at)=>at!==index)})} aria-label="Sacar este producto"><X aria-hidden="true"/></button>}
        </div>)}
        {draft.parts.length<MAX_COMBO_PARTS&&<button type="button" className="p-linkBtn p-op-comboAdd" onClick={()=>setDraft(current=>current&&{...current,parts:[...current.parts,{variantId:null,units:1}]})}>Agregar otro producto</button>}
        {preview&&<div className="p-note p-op-packNote">{profit&&<span>{preview.cost===null?'A un producto le falta el costo, así que no se puede calcular cuánto te cuesta.':`Te cuesta ${money(preview.cost)}.`}</span>} <span>{preview.canMake===null?'Un producto no lleva stock en tu tienda, así que no se sabe cuántos podés armar.':`Con el stock que tenés podés armar ${num(preview.canMake)}.`}</span></div>}
        <small className="p-sub">Al guardarlo, su stock deja de contarse aparte: usalo si lo armás cuando te lo compran. Si ya lo tenés armado en cajas, no lo cargues acá.</small>
        <div className="p-op-dupActions"><button type="button" className="p-btn p-small p-primary" disabled={!ready||busy==='combo'} onClick={()=>void saveDraft()}>Guardar</button><button type="button" className="p-btn p-small p-ghost" disabled={busy==='combo'} onClick={()=>{setDraft(null);setFailed(null);}}>Cancelar</button>{error('combo')}</div>
      </div>}
      {combos.map(combo=>{const key=`quitar:${combo.row.variant_id}`,loaded=combo.row.effective_cost,different=combo.cost!==null&&loaded>0&&Math.abs(loaded-combo.cost)>Math.max(1,combo.cost*.01);return <div className="p-op-comboRow" key={combo.row.variant_id}>
        <Logo provider={combo.row.provider}/>
        <div className="p-op-packName"><span>{combo.row.product_name}</span><small>{combo.parts.map(part=>`${part.units} × ${part.row.product_name}`).join(' + ')}</small></div>
        <div className="p-op-comboData"><small>{combo.parts.length===1&&combo.parts[0].units===1?'Tenés':'Podés armar'}</small><b className="p-mono">{combo.canMake===null?'—':num(combo.canMake)}</b></div>
        {profit&&<div className="p-op-comboData"><small>Te cuesta</small><b className="p-mono">{combo.cost===null?'—':money(combo.cost)}</b>{different&&<small className="p-op-comboWarn">{`En Costos tiene ${money(loaded)}`}</small>}</div>}
        {canManage&&<div className="p-op-comboAct"><button type="button" className="p-linkBtn" disabled={busy===key} onClick={()=>{setFailed(null);setDraft({variantId:combo.row.variant_id,parts:combo.parts.map(part=>({variantId:part.row.variant_id,units:part.units})),editing:true});}}>Editar</button><button type="button" className="p-linkBtn" disabled={busy===key} onClick={()=>void save(key,'PUT',{variantId:combo.row.variant_id,parts:[]})}>Separar</button>{error(key)}</div>}
      </div>;})}
    </div>
    <p className="p-op-why">Cómo funciona: lo que confirmás acá se cuenta una sola vez en el valor de tu stock, y sus ventas suman para saber cuánto te dura y cuándo pedir. Rentia no cambia el stock de tu tienda ni el de Mercado Libre: ese lo seguís manejando vos.</p>
  </>;
}
