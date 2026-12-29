'use client';

import { Fragment, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react';
import { mainReason, productState, type ProductChange, type ProductGroup, type ProductSort } from '../../lib/product-profit';
import { roundTotals } from '../../lib/rounding';
import CardTable from './card-table';
import ProductDetail, { reasonText } from './product-detail';
import { ChannelLogo, ProductPhoto, STATES, count, percent } from './product-parts';

type Money=(value:number)=>string;
type Column=[ProductSort,string];

// La tabla única de Productos: una fila por producto, se ordena tocando la columna y se abre tocando la fila.
export default function ProductTable({products,changeOf,previousName,comparing,withAds,sort,ascending,onSort,money,unit}:{products:ProductGroup[];changeOf:(item:ProductGroup)=>ProductChange|null;previousName:string;comparing:boolean;withAds:boolean;sort:ProductSort;ascending:boolean;onSort:(sort:ProductSort)=>void;money:Money;unit:number}) {
  const [open,setOpen]=useState<string|null>(null);
  const columns:Column[]=[['units','Unidades'],['revenue','Facturación'],...(withAds?[['ads','Publicidad']] as Column[]:[]),['final',withAds?'Te quedó':'Ganancia'],['margin','Margen'],...(comparing?[['change','Contra el anterior']] as Column[]:[])];
  return <CardTable className="p-fit p-pd-table"><table>
    <thead><tr><th>Producto</th>{columns.map(([key,label])=><th key={key} className="p-r" data-label={label} aria-sort={sort===key?ascending?'ascending':'descending':'none'}><button type="button" className={`p-pd-sort ${sort===key?'is-on':''}`} onClick={()=>onSort(key)}><span>{label}</span>{sort===key&&(ascending?<ArrowUp aria-hidden="true"/>:<ArrowDown aria-hidden="true"/>)}</button></th>)}</tr></thead>
    <tbody>{products.map(product=>{
      const view=roundTotals(product.before,product.ads,unit),[label,tone]=STATES[productState(product)],change=changeOf(product),reason=change&&mainReason(change),expanded=open===product.key;
      const toggle=()=>setOpen(expanded?null:product.key);
      return <Fragment key={product.key}>
        <tr className={`p-pd-row ${expanded?'p-rowOn':''}`} data-focus={product.name} onClick={toggle}>
          <td><button type="button" className="p-pd-name" aria-expanded={expanded} onClick={event=>{event.stopPropagation();toggle();}}><ProductPhoto src={product.image}/><span><b translate="no">{product.name}</b><span className="p-pd-tags">{product.channels.map(channel=><ChannelLogo key={channel.provider} provider={channel.provider}/>)}<span className={`p-chip ${tone}`}>{label}</span></span></span><ChevronDown className="p-pd-chev" aria-hidden="true"/></button></td>
          <td className="p-r p-mono">{count(product.units)}</td>
          <td className="p-r p-mono">{money(product.revenue)}</td>
          {withAds&&<td className={`p-r p-mono ${view.minus>0?'':'p-pg-muted'}`}>{view.minus>0?`− ${money(view.minus)}`:'—'}</td>}
          <td className="p-r p-pd-final"><b className={`p-mono ${view.result<0?'p-neg':product.complete?'p-pos':''}`}>{money(view.result)}</b>{!product.complete&&<small className="p-pd-reason">sin restar su costo</small>}</td>
          <td className={`p-r p-mono ${product.final<0?'p-neg':''}`}>{percent(product.revenue>0?product.final/product.revenue:null)}</td>
          {comparing&&<td className="p-r">{!change?<span className="p-pg-muted">—</span>:change.status==='nuevo'?<span className="p-chip p-n">No se vendía</span>:change.status==='igual'?<span className="p-pg-muted">Casi igual</span>:<><b className={`p-mono ${change.final<0?'p-neg':'p-pos'}`}>{change.final>0?'+ ':'− '}{money(Math.abs(change.final))}</b>{reason&&<small className="p-pd-reason">{reasonText(reason)}</small>}</>}</td>}
        </tr>
        {expanded&&<tr className="p-pd-open"><td colSpan={columns.length+1}><ProductDetail product={product} change={change} previousName={previousName} money={money} unit={unit}/></td></tr>}
      </Fragment>;
    })}{!products.length&&<tr><td colSpan={columns.length+1} className="p-empty">No hay productos para este filtro.</td></tr>}</tbody>
  </table></CardTable>;
}
