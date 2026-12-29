'use client';

import { useState } from 'react';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import { salesChannelLabel } from '../../lib/sales-channels';
import type { OverOffer } from '../../lib/stock-packs';
import type { ProductAnalyticsRow } from '../../app/panel/shared';
import { ChannelLogo, count } from './product-parts';

const FIRST=3;
const listingUrl=(row:ProductAnalyticsRow)=>row.provider==='mercadolibre'&&/^MLA\d+$/.test(row.external_product_id)?`https://articulo.mercadolibre.com.ar/MLA-${row.external_product_id.slice(3)}`:null;

// Publicaciones que ofrecen más unidades de las que se pueden armar con el stock que hay.
export default function StockOver({items,onPacks}:{items:OverOffer<ProductAnalyticsRow>[];onPacks:()=>void}) {
  const [all,setAll]=useState(false);
  if(!items.length)return null;
  return <div className="p-card p-reveal p-iv-over">
    <div className="p-iv-overHead"><AlertTriangle aria-hidden="true"/><div><h3>{items.length===1?'1 publicación ofrece más de lo que tenés':`${items.length} publicaciones ofrecen más de lo que tenés`}</h3><p className="p-sub">Podrías vender algo que no tenés. Cambiá la cantidad en cada canal: Rentia no toca tu stock.</p></div></div>
    <ul>{(all?items:items.slice(0,FIRST)).map(({row,offers,canMake})=>{const url=listingUrl(row),channel=salesChannelLabel(row.provider);return <li key={row.variant_id}>
      <ChannelLogo provider={row.provider}/>
      <div><b translate="no">{row.product_name}</b>{url&&<a href={url} target="_blank" rel="noreferrer">Ver publicación<ExternalLink aria-hidden="true"/></a>}</div>
      <span className="p-iv-overNum"><small>Ofrece</small><b className="p-mono p-neg">{count(offers)}</b></span>
      <span className="p-iv-overNum"><small>Te alcanza para</small><b className="p-mono">{count(canMake)}</b></span>
      <span className="p-iv-overDo">{canMake>0?`Ponelo en ${count(canMake)} en ${channel}`:`Pausalo en ${channel}`}</span>
    </li>;})}</ul>
    <div className="p-iv-overFoot">{items.length>FIRST&&<button type="button" className="p-btn p-small" aria-expanded={all} onClick={()=>setAll(value=>!value)}>{all?'Ver menos':`Ver todas (${items.length})`}</button>}<button type="button" className="p-linkBtn" onClick={onPacks}>Ver de qué stock sale cada una</button></div>
  </div>;
}
