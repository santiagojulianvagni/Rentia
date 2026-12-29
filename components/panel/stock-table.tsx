'use client';

import { Fragment, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react';
import { INVENTORY_LABELS, OVERSTOCK_DAYS, type InventoryStatus } from '../../lib/inventory-plan';
import type { StockItem, StockSort } from '../../lib/stock-view';
import type { ProductAnalyticsRow } from '../../app/panel/shared';
import CardTable from './card-table';
import { ChannelLogo, ProductPhoto, count } from './product-parts';
import { durText, orderText, rateText, saleDay } from './stock-text';
import { useSeesProfit } from '../../app/panel/shared';

type Item=StockItem<ProductAnalyticsRow>;
const CHIP:Record<InventoryStatus,string>={pedir:'p-r',pronto:'p-a',saludable:'p-g',sobrestock:'p-a',sin_movimiento:'p-r',sin_stock:'p-r',no_controla:'p-n'};
const COLOR:Record<InventoryStatus,string>={pedir:'#ff6678',pronto:'#f5c451',saludable:'#32d583',sobrestock:'#f5c451',sin_movimiento:'#ff6678',sin_stock:'#ff6678',no_controla:'#16283a'};
const BAR_DAYS=240;
const COLUMNS:[StockSort,string][]=[['stock','Stock'],['rate','Vende por día'],['days','Te alcanza para'],['value','Plata en stock']];

// Qué conviene hacer, en una línea, y el dato que lo explica.
function advice({row,exit,pace}:Item,money:(value:number)=>string,now:number,profit:boolean):[string,string|null] {
  const {plan}=row;
  if(plan.status==='no_controla')return ['Activá el control de stock en tu tienda',null];
  if(plan.status==='sin_movimiento') {
    const last=!pace?null:pace.last?`Última venta: ${saleDay(pace.last)}`:'Sin ventas registradas';
    if(!profit)return ['Promocionalo o armá un combo',last];
    if(!plan.cost)return ['Cargá su costo para saber hasta cuánto bajarlo',last];
    if(!exit)return ['Promocionalo o armá un combo',last];
    return [exit.room==='baja'?`Podés bajarlo hasta ${money(exit.floor)} sin perder`:`Su precio no cubre los costos: hacen falta ${money(exit.floor)}`,last];
  }
  if(plan.status==='sobrestock')return ['No compres más',plan.cost?`Te sobran ${count(plan.extraUnits)} u. (${money(plan.extraValue)})`:`Te sobran ${count(plan.extraUnits)} u.`];
  if(plan.rate<=0)return ['Sin ventas en 30 días: no hace falta pedir',null];
  const when=orderText(plan,now),cost=plan.cost?`Son ${money(plan.orderValue)} al costo`:null;
  return [when===null?`Pedí ${count(plan.orderQty)} u. hoy`:plan.status==='pronto'?`Pedí ${count(plan.orderQty)} u. antes del ${when}`:`Pedí ${count(plan.orderQty)} u. el ${when}`,cost];
}

export default function StockTable({items,sort,ascending,onSort,money,now,detail}:{items:Item[];sort:StockSort;ascending:boolean;onSort:(sort:StockSort)=>void;money:(value:number)=>string;now:number;detail:(item:Item)=>ReactNode}) {
  const [open,setOpen]=useState<number|null>(null),profit=useSeesProfit(),columns=profit?COLUMNS:COLUMNS.filter(([key])=>key!=='value');
  return <CardTable className="p-fit p-pd-table p-iv-table"><table>
    <thead><tr><th>Producto</th>{columns.map(([key,label])=><th key={key} className={key==='days'?undefined:'p-r'} data-label={label} aria-sort={sort===key?ascending?'ascending':'descending':'none'}><button type="button" className={`p-pd-sort ${sort===key?'is-on':''}`} onClick={()=>onSort(key)}><span>{label}</span>{sort===key&&(ascending?<ArrowUp aria-hidden="true"/>:<ArrowDown aria-hidden="true"/>)}</button></th>)}<th>Qué hacer</th></tr></thead>
    <tbody>{items.map(item=>{
      const {row,note}=item,{plan}=row,id=row.variant_id,expanded=open===id,[text,extra]=advice(item,money,now,profit);
      const toggle=()=>setOpen(expanded?null:id);
      return <Fragment key={id}>
        <tr className={`p-pd-row ${expanded?'p-rowOn':''}`} data-focus={row.product_name} onClick={toggle}>
          <td><button type="button" className="p-pd-name" aria-expanded={expanded} onClick={event=>{event.stopPropagation();toggle();}}><ProductPhoto src={row.image_url}/><span><b translate="no">{row.product_name}</b><span className="p-pd-tags">{item.providers.map(provider=><ChannelLogo key={provider} provider={provider}/>)}{row.sku&&<small translate="no">{row.sku}</small>}<span className={`p-chip ${CHIP[plan.status]}`}>{INVENTORY_LABELS[plan.status]}</span></span></span><ChevronDown className="p-pd-chev" aria-hidden="true"/></button></td>
          <td className="p-r p-mono">{plan.stock===null?'—':count(plan.stock)}{plan.stock!==null&&row.fullUnits>0&&<small className="p-op-inFull">{`${count(row.fullUnits)} en Full`}</small>}{plan.incoming>0&&<small className="p-op-way">{`+ ${count(plan.incoming)} en camino`}</small>}</td>
          <td className="p-r p-mono">{plan.rate===0?'0':rateText(plan.rate)}</td>
          <td>{plan.stock===null?<span className="p-iv-soft">La tienda no lleva el stock</span>:plan.stock<=0?<span className="p-iv-soft">Sin stock</span>:plan.days===null?<span className="p-iv-soft">No se vendió en 30 días</span>:<div className="p-iv-days">
            <span className="p-op-durBar" title="Las rayitas marcan 1 mes y 6 meses"><i style={{width:`${Math.min(100,plan.days/BAR_DAYS*100)}%`,background:COLOR[plan.status]}}/><u style={{left:`${30/BAR_DAYS*100}%`}}/><u style={{left:`${OVERSTOCK_DAYS/BAR_DAYS*100}%`}}/></span><span className="p-op-durText">{durText(plan.days)}</span>
            {note?.kind==='freno'&&<small className="p-iv-stop">{`Frenado: ${note.days} días sin vender`}</small>}
          </div>}</td>
          {profit&&<td className={`p-r p-mono ${plan.status==='sin_movimiento'&&plan.value>0?'p-neg':''}`}>{plan.stock===null?'—':plan.cost?money(plan.value):<span className="p-chip p-a">Sin costo</span>}</td>}
          <td className="p-iv-do"><b>{text}</b>{extra&&<small>{extra}</small>}</td>
        </tr>
        {expanded&&<tr className="p-pd-open"><td colSpan={columns.length+2}>{detail(item)}</td></tr>}
      </Fragment>;
    })}{!items.length&&<tr><td colSpan={columns.length+2} className="p-empty">No hay productos para este filtro.</td></tr>}</tbody>
  </table></CardTable>;
}
