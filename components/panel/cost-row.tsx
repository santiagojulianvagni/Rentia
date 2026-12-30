'use client';

import { useState } from 'react';
import { Archive, ArrowUpDown, ChevronDown, RotateCcw } from 'lucide-react';
import { ChannelLogo, ProductPhoto, count, percent } from './product-parts';
import { confirmDialog } from './rp-confirm';
import type { ProductCostRow } from '../product-costs';
import { costInputDisplay, costInputEdit, parseCost } from '../../lib/amount-input';
import { costHistory, leftOf, optionName, ownCost, storedCost, type CostDraft, type CostGroup, type CostPart, type Left } from '../../lib/cost-list';
import { cents } from '../../lib/import-cost';
import { argentinaDay } from '../../lib/local-date';

// Un producto de Costo de productos: su costo, lo que te queda y, al abrirlo, sus opciones, los packs y publicaciones que
// lo usan y qué costo tuvo antes.
type Entry={text:string;usd:boolean};
export type CostTools={
  draft:CostDraft;after:Map<number,number>;parts:Map<number,CostPart[]>;invalid:Set<number>;rate:number|null;canManage:boolean;busy:boolean;
  change:(ids:number[],entry:Entry|null)=>void;money:(value:number)=>string;
};
const day=(value:string)=>argentinaDay(value).split('-').reverse().join('/');
const dayText=(value:string)=>value.split('-').reverse().join('/');
// Un costo vale hasta el día anterior al cambio.
const lastDay=(value:string)=>dayText(new Date(Date.parse(`${value}T12:00:00Z`)-86_400_000).toISOString().slice(0,10));

// El importe con su moneda. Tocar «$» lo pasa a dólares y al revés.
function CostField({ids,shown,varies,name,tools}:{ids:number[];shown:Entry;varies:boolean;name:string;tools:CostTools}) {
  const {rate,canManage,busy,change}=tools;
  const [editing,setEditing]=useState<string|null>(null);
  const dirty=ids.some(id=>tools.draft[id]),wrong=ids.some(id=>tools.invalid.has(id)),value=parseCost(shown.text);
  const pretty=shown.text.trim()===''||!Number.isFinite(value)?shown.text:costInputDisplay(value).replace(/^\$\s/,'');
  const swap=()=>{
    if(!rate)return;
    const known=shown.text.trim()!==''&&Number.isFinite(value)&&value>0;
    change(ids,{text:known?costInputEdit(cents(shown.usd?value*rate:value/rate)):'',usd:!shown.usd});
  };
  return <span className={`p-co-field ${dirty?'is-dirty':''} ${wrong?'is-wrong':''}`}>
    {rate?<button type="button" onClick={swap} disabled={!canManage||busy||varies} title={shown.usd?'Pasarlo a pesos':'Cargarlo en dólares'} aria-label={shown.usd?'Pasarlo a pesos':'Cargarlo en dólares'}>{shown.usd?'US$':'$'}<ArrowUpDown aria-hidden="true"/></button>:<i>$</i>}
    <input value={editing??pretty} inputMode="decimal" disabled={!canManage||busy} placeholder={varies?'Varía':'Escribí el costo'} aria-label={`Costo de ${name}`}
      onFocus={()=>setEditing(shown.text)} onChange={event=>{setEditing(event.target.value);change(ids,{text:event.target.value,usd:shown.usd});}} onBlur={()=>setEditing(null)}/>
  </span>;
}

const LEFT_CLASS={bien:'',poco:'is-low',pierde:'is-loss'};
function LeftCell({left,more,money}:{left:Left|null;more?:boolean;money:(value:number)=>string}) {
  if(!left)return <span className="p-co-left"><b>—</b></span>;
  return <span className={`p-co-left ${LEFT_CLASS[left.state]}`}><b className="p-mono">{more&&<em>desde </em>}{money(left.amount)}</b><small>{left.state==='pierde'?'Perdés plata':left.state==='poco'?`Te queda poco: ${percent(left.share)}`:`${percent(left.share)} del precio`}</small></span>;
}
export const worstLeft=(list:Array<Left|null>)=>list.reduce<Left|null>((worst,left)=>left&&(!worst||left.share<worst.share)?left:worst,null);

export default function CostProduct({group,tools,combo,review,onReview,onForget,onArchive,onNavigate}:{group:CostGroup<ProductCostRow>;tools:CostTools;combo:boolean;review:boolean;onReview:()=>void;onForget:(rows:ProductCostRow[])=>void;onArchive:()=>void;onNavigate:(section:string)=>void}) {
  const [open,setOpen]=useState(false);
  const {draft,after,parts,money,canManage,busy,change,rate}=tools,first=group.options[0];
  const cost=(row:ProductCostRow)=>after.get(row.variant_id)||0;
  const entry=(row:ProductCostRow):Entry=>{
    const mine=draft[row.variant_id];
    if(mine&&(mine.text.trim()!==''||!(cost(row)>0)))return mine;
    if(!mine&&row.cost_usd)return storedCost(row);
    return {text:cost(row)>0?costInputEdit(cost(row)):'',usd:mine?.usd??false};
  };
  // Un solo campo para todas las opciones que no salen de otro producto.
  const free=group.options.filter(row=>!parts.has(row.variant_id)),main=free.length?free:group.options,entries=main.map(entry);
  const varies=entries.some(item=>item.text!==entries[0].text||item.usd!==entries[0].usd),shown=varies?{text:'',usd:false}:entries[0];
  const prices=group.options.map(row=>Number(row.price)).filter(price=>price>0),low=Math.min(...prices),high=Math.max(...prices);
  const lefts=group.options.map(row=>leftOf(Number(row.price),cost(row))),left=worstLeft(lefts),lefter=lefts.some(item=>item&&left&&Math.abs(item.amount-left.amount)>=1);
  const bad=group.follows.map(({row})=>leftOf(Number(row.price),cost(row))).filter(item=>item&&item.state!=='bien') as Left[],losing=bad.filter(item=>item.state==='pierde').length;
  const channels=[...new Set([...group.options,...group.follows.map(item=>item.row)].map(row=>row.provider))],listings=new Set([...group.options,...group.follows.map(item=>item.row)].map(row=>row.product_id)).size;
  const history=varies?[]:costHistory(main[0]),missing=main.some(row=>!(cost(row)>0));
  const name=(row:ProductCostRow,list:ProductCostRow[])=>optionName(list,row);

  function note(row:ProductCostRow) {
    const mine=draft[row.variant_id],from=parts.get(row.variant_id);
    if(tools.invalid.has(row.variant_id))return <small className="is-loss">Escribilo como 7.000 o 7000,50</small>;
    const current=entry(row);
    if(current.usd)return rate&&cost(row)>0?<small>{`Son ${money(cost(row))} con el dólar de hoy`}</small>:<small>En dólares</small>;
    if(mine)return <small className="is-low">Sin guardar</small>;
    if(from?.length===1&&!ownCost(cost(row),from,after).own&&cost(row)>0)return <small>{from[0].units>1?`${from[0].units} × ${money(after.get(from[0].variantId)||0)}`:'El mismo del producto'}</small>;
    if(from&&from.length>1&&!ownCost(cost(row),from,after).own&&cost(row)>0)return <small>La suma de lo que lleva</small>;
    if(row.manual_cost!==null)return row.manual_cost_updated_at?<small>{`Lo cargaste el ${day(row.manual_cost_updated_at)}`}</small>:<small>Lo cargaste vos</small>;
    if(row.store_cost>0)return <small>{row.provider==='shopify'?'Lo trae Shopify':'Lo trae Tiendanube'}</small>;
    return <small className="is-low">Falta el costo</small>;
  }
  // Una opción, un pack o una publicación: el mismo renglón chico.
  const line=(row:ProductCostRow,title:React.ReactNode)=>{
    const from=parts.get(row.variant_id),own=ownCost(cost(row),from,after),value=entry(row);
    return <li key={row.variant_id}>
      <span className="p-co-lineName">{title}<small>{Number(row.price)>0?`Se vende a ${money(Number(row.price))}`:'Sin precio'}{row.sku&&<> · <span translate="no">{row.sku}</span></>}</small></span>
      <span className="p-co-cost"><CostField ids={[row.variant_id]} shown={value} varies={false} name={row.product_name} tools={tools}/>{own.own&&!draft[row.variant_id]?<small className="is-low">Tiene un costo propio</small>:note(row)}
        {own.own&&canManage&&<button type="button" className="p-co-link" disabled={busy} onClick={()=>change([row.variant_id],{text:costInputEdit(own.from!),usd:false})}>{`Usar ${money(own.from!)}, el que sale de sus productos`}</button>}
        {!from&&row.store_cost>0&&row.manual_cost!==null&&!draft[row.variant_id]&&canManage&&<button type="button" className="p-co-link" disabled={busy} onClick={()=>change([row.variant_id],{text:'',usd:false})}>{`Usar el de la tienda: ${money(row.store_cost)}`}</button>}
      </span>
      <LeftCell left={leftOf(Number(row.price),cost(row))} money={money}/>
    </li>;
  };
  const title=(row:ProductCostRow,list:ProductCostRow[])=>name(row,list)?<b translate="no">{name(row,list)}</b>:<b>{`Opción ${list.indexOf(row)+1} de ${list.length}`}</b>;

  return <article className={`p-co-item ${open?'is-open':''} ${missing?'is-missing':''}`}>
    <div className="p-co-row">
      <button type="button" className="p-co-name" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>
        <ProductPhoto src={first.image_url}/>
        <span><b translate="no">{group.name}</b><small className="p-co-meta">{channels.map(provider=><ChannelLogo key={provider} provider={provider}/>)}{listings>1&&<span>{`${listings} publicaciones`}</span>}{group.options.length>1&&<span>{`${group.options.length} opciones`}</span>}<span>{group.sold===1?'1 vendida':`${count(group.sold)} vendidas`}</span></small></span>
      </button>
      <span className="p-co-price"><i className="p-co-label">Precio</i><b className="p-mono">{prices.length?high-low<1?money(low):<><span>{money(low)}</span> a <span>{money(high)}</span></>:'—'}</b></span>
      <span className="p-co-cost"><i className="p-co-label">Costo</i><CostField ids={main.map(row=>row.variant_id)} shown={shown} varies={varies} name={group.name} tools={tools}/>
        {varies?<button type="button" className="p-co-link" onClick={()=>setOpen(true)}>Ver el de cada opción</button>:note(main[0])}
        {main.some(row=>draft[row.variant_id])&&<button type="button" className="p-co-link" onClick={()=>change(main.map(row=>row.variant_id),null)}><RotateCcw aria-hidden="true"/>Deshacer</button>}</span>
      <span className="p-co-leftBox"><i className="p-co-label">Te queda</i><LeftCell left={left} more={lefter} money={money}/>{bad.length>0&&<button type="button" className={`p-co-link ${losing?'is-loss':'is-low'}`} onClick={()=>setOpen(true)}>{losing?losing===1?'Perdés en 1 publicación':`Perdés en ${losing} publicaciones`:bad.length===1?'Poco en 1 publicación':`Poco en ${bad.length} publicaciones`}</button>}</span>
      <button type="button" className="p-co-chev" aria-label={open?'Cerrar el detalle':'Ver el detalle'} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><ChevronDown aria-hidden="true"/></button>
    </div>
    {combo&&canManage&&<p className="p-co-hint"><span>Parece un combo. Decinos qué productos lleva y su costo se calcula solo.</span><button type="button" className="p-btn p-small" onClick={()=>onNavigate('inventario:packs')}>Decir qué lleva</button></p>}
    {review&&canManage&&<p className="p-co-hint"><span>Hace más de 3 meses que no lo revisás.</span><button type="button" className="p-btn p-small" disabled={busy} onClick={onReview}>Sigue igual</button></p>}
    {open&&<div className="p-co-detail">
      {group.options.length>1&&<section><h4>Cada opción</h4><ul className="p-co-lines">{group.options.map(row=>line(row,title(row,group.options)))}</ul></section>}
      {group.follows.length>0&&<section><h4>También se vende como</h4><p>Toman el costo de este producto. Si alguna te cuesta distinto, escribilo.</p><ul className="p-co-lines">{group.follows.map(({row})=>line(row,<b><ChannelLogo provider={row.provider}/><span translate="no">{row.product_name}</span></b>))}</ul></section>}
      {group.parts.length>0&&<section><h4>De qué sale</h4><p>{group.parts.length===1?'Su costo sale de otro producto tuyo.':`Su costo es la suma de los ${group.parts.length} productos que lleva.`}</p></section>}
      <section><h4>Qué costo tuvo</h4>
        {history.length?<ul className="p-co-history">{history.map((item,index)=><li key={item.until||'hoy'} className={index?'':'is-now'}><b className="p-mono">{money(item.cost)}</b><span>{!item.until?item.from?`Desde el ${dayText(item.from)} hasta hoy`:'Todas las ventas':item.from?`Del ${dayText(item.from)} al ${lastDay(item.until)}`:`Antes del ${dayText(item.until)}`}</span></li>)}</ul>
          :varies?<p>Cada opción tiene su costo.</p>:missing?<p>Todavía no tiene costo: sus ventas no suman ganancia.</p>:<p>Siempre fue el mismo: todas tus ventas usan este costo.</p>}
        {history.length>1&&canManage&&<button type="button" className="p-btn p-small" disabled={busy||main.some(row=>draft[row.variant_id])} onClick={async()=>{if(await confirmDialog({title:'¿Usar este costo en todas las ventas?',message:`Las ventas viejas pasan a usar ${money(cost(main[0]))} y se borran los costos de antes. Tu ganancia de esas fechas va a cambiar.`,confirmLabel:'Sí, en todas'}))onForget(main);}}>Usar el de hoy en todas las ventas</button>}
      </section>
      {canManage&&<div className="p-co-foot"><button type="button" className="p-btn p-small p-ghost" disabled={busy} onClick={onArchive}><Archive className="p-i" aria-hidden="true"/>Archivar</button><small>Lo saca de esta lista y de los avisos. Sus ventas quedan y tu tienda no cambia.</small></div>}
    </div>}
  </article>;
}
