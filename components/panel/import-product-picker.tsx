'use client';

import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { ChannelLogo, ProductPhoto } from './product-parts';
import type { ImportProduct } from './import-shared';

const SHOWN=8;
const plain=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

// Un solo campo: buscás un producto de tu tienda o escribís el nombre de uno que todavía no vendés.
export default function ImportProductPicker({value,name,products,taken,disabled,onChange}:{value:number|null;name:string;products:ImportProduct[];taken:number[];disabled?:boolean;onChange:(next:{variantId:number|null;name:string})=>void}) {
  const id=useId(),[open,setOpen]=useState(false),[active,setActive]=useState(0);
  const chosen=value===null?null:products.find(item=>item.variantId===value)||null;
  const found=useMemo(()=>{
    const words=plain(name).split(/\s+/).filter(Boolean),free=products.filter(item=>!taken.includes(item.variantId));
    return (words.length?free.filter(item=>{const text=plain(`${item.name} ${item.sku||''}`);return words.every(word=>text.includes(word));}):free).slice(0,SHOWN);
  },[name,products,taken]);
  const pick=(item:ImportProduct)=>{onChange({variantId:item.variantId,name:item.name});setOpen(false);};
  function keys(event:KeyboardEvent) {
    if(!open||!found.length)return;
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();setActive(current=>(current+(event.key==='ArrowDown'?1:found.length-1))%found.length);}
    else if(event.key==='Enter'){event.preventDefault();pick(found[Math.min(active,found.length-1)]);}
    else if(event.key==='Escape')setOpen(false);
  }
  if(value!==null)return <div className="p-im-chosen"><ProductPhoto src={chosen?.image||null}/><span><b translate="no">{chosen?.name||name||'Producto de tu tienda'}</b>{chosen?.sku&&<small translate="no">{chosen.sku}</small>}</span>{chosen&&<ChannelLogo provider={chosen.provider}/>}<button type="button" className="p-iconBtn" aria-label="Elegir otro producto" disabled={disabled} onClick={()=>onChange({variantId:null,name:''})}><X aria-hidden="true"/></button></div>;
  return <div className="p-im-pick" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setOpen(false);}}>
    <span className="p-input"><input value={name} maxLength={120} disabled={disabled} role="combobox" aria-expanded={open&&found.length>0} aria-controls={id} aria-autocomplete="list" aria-activedescendant={open&&found.length?`${id}-${Math.min(active,found.length-1)}`:undefined}
      onFocus={()=>{setOpen(true);setActive(0);}} onKeyDown={keys} onChange={event=>{onChange({variantId:null,name:event.target.value});setOpen(true);setActive(0);}} placeholder="Buscá un producto o escribí uno nuevo" aria-label="Producto"/></span>
    {open&&found.length>0&&<ul id={id} role="listbox" aria-label="Productos de tu tienda">{found.map((item,index)=><li key={item.variantId} id={`${id}-${index}`} role="option" aria-selected={index===active} className={index===active?'is-on':undefined} onMouseEnter={()=>setActive(index)} onMouseDown={event=>{event.preventDefault();pick(item);}}><ProductPhoto src={item.image}/><span><b translate="no">{item.name}</b>{item.sku&&<small translate="no">{item.sku}</small>}</span><ChannelLogo provider={item.provider}/></li>)}</ul>}
  </div>;
}
