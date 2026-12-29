'use client';

import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import RpSelect from './rp-select';
import { CHANNELS, IVA_OPTIONS, NO_CONNECTION, postJson, type Channel } from './invoicing-shared';

type Product={provider:Channel;id:string;name:string;image:string|null;rate:number|null};

// IVA por producto: solo para tiendas que hacen Factura B y venden algo con otro IVA. Se busca el producto y se elige.
export default function InvoicingIva({general,canManage,onChange}:{general:number;canManage:boolean;onChange:()=>void}) {
  const [query,setQuery]=useState('');
  const [products,setProducts]=useState<Product[]|null>(null);
  const [saving,setSaving]=useState('');
  const [error,setError]=useState('');
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    const controller=new AbortController(),timer=window.setTimeout(()=>{
      fetch(`/api/invoicing/products?q=${encodeURIComponent(query.trim())}`,{cache:'no-store',signal:controller.signal}).then(response=>{if(!response.ok)throw new Error();return response.json();}).then((data:{products:Product[]})=>{setProducts(data.products);setError('');}).catch(()=>{if(!controller.signal.aborted)setError(NO_CONNECTION);});
    },query?250:0);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[query,version]);
  async function choose(product:Product,value:string) {
    setSaving(`${product.provider}:${product.id}`);
    const {ok}=await postJson('/api/invoicing/products',{provider:product.provider,id:product.id,rate:value===''?null:Number(value)}).catch(()=>({ok:false}));
    setSaving('');
    if(!ok){setError('No pudimos guardar el IVA de ese producto. Probá de nuevo.');return;}
    setVersion(current=>current+1);onChange();
  }
  const generalLabel=IVA_OPTIONS.find(([value])=>Number(value)===general)?.[1]??`${general} %`;
  return <div className="p-fxIva">
    <b>¿Vendés algo con otro IVA?</b>
    <p className="p-sub">{`Buscá el producto y elegí el suyo. Todos los demás usan el general, ${generalLabel}.`}</p>
    <label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar un producto" aria-label="Buscar un producto para cambiarle el IVA"/>{query&&<button type="button" className="p-od-clear" onClick={()=>setQuery('')} aria-label="Borrar la búsqueda"><X aria-hidden="true"/></button>}</label>
    {error&&<p className="p-fxError" role="alert">{error}</p>}
    {products&&!products.length&&query.trim()&&<p className="p-sub">No encontramos ningún producto con ese nombre.</p>}
    {products&&products.length>0&&<ul className="p-fxIvaList">{products.map(product=><li key={`${product.provider}:${product.id}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {product.image?<img src={product.image} alt="" loading="lazy"/>:<span className="p-fxNoImage" aria-hidden="true"/>}
      <span><b translate="no">{product.name}</b><small>{CHANNELS[product.provider].label}</small></span>
      <span className="p-input"><RpSelect value={product.rate===null?'':String(product.rate)} onChange={event=>void choose(product,event.target.value)} disabled={!canManage||saving===`${product.provider}:${product.id}`} aria-label="IVA del producto"><option value="">General</option>{IVA_OPTIONS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</RpSelect></span>
    </li>)}</ul>}
  </div>;
}
