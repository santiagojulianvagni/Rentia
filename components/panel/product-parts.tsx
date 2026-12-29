'use client';

import { useState } from 'react';
import { Package } from 'lucide-react';
import { salesChannelLabel } from '../../lib/sales-channels';
import type { ProductState } from '../../lib/product-profit';

// Piezas chicas que comparten la tabla, el detalle y los productos sin ventas.
const LOGOS:Record<string,string>={mercadolibre:'/brands/mercado-libre-icon.png',tiendanube:'/brands/tiendanube-icon.png',shopify:'/brands/shopify.svg'};
export const ChannelLogo=({provider}:{provider:string})=><img className="p-pd-logo" src={LOGOS[provider]||'/brands/local.svg'} alt={salesChannelLabel(provider)} title={salesChannelLabel(provider)}/>;

export function ProductPhoto({src}:{src:string|null}) {
  const [failed,setFailed]=useState(false);
  return <span className="p-pd-photo" aria-hidden="true">{src&&!failed?<img src={src} alt="" loading="lazy" onError={()=>setFailed(true)}/>:<Package className="p-i"/>}</span>;
}

export const percent=(value:number|null)=>value===null?'—':`${(value*100).toFixed(1).replace('.',',')} %`;
export const count=(value:number)=>value.toLocaleString('es-AR');
export const STATES:Record<ProductState,[string,string]>={rentable:['Rentable','p-g'],limite:['Al límite','p-a'],pierde:['Pierde plata','p-r'],'sin-margen':['No deja margen','p-r'],'falta-costo':['Falta su costo','p-a'],'sin-publicidad':['Sin publicidad propia','p-n'],'sin-ventas':['Sin ventas','p-n']};
