'use client';

import { useState } from 'react';
import { ArrowRight, Boxes, Building2, Megaphone, Plane, Sparkles, Wallet, type LucideIcon } from 'lucide-react';
import type { UsdRateKind } from '../../lib/ad-currency';
import { parsePercent } from '../../lib/amount-input';
import { dollarRise, type DollarLoad, type SalesInDollars } from '../../lib/dollar-use';
import { salesChannelLabel } from '../../lib/sales-channels';
import CardTable from './card-table';
import { dollars, pesos, percentText, wholePesos, type DollarData } from './dollar-shared';

const adRate:Record<UsdRateKind,string>={tarjeta:'Con el dólar tarjeta de cada día',oficial:'Con el dólar oficial de cada día',mep:'Con el dólar MEP de cada día'};
const count=(value:number)=>value.toLocaleString('es-AR');

// En qué se usa el dólar de la tienda y cuánto hay cargado. Aparte, los dólares que no dependen de esta elección.
export function DollarUses({data,load,ads,billing,onNavigate}:{data:DollarData;load:DollarLoad;ads:{pesos:number;kind:UsdRateKind}|null;billing:'mercadopago'|'shopify'|null;onNavigate:(section:string)=>void}) {
  const {imports,accounts}=data.pending,products=load.products.length;
  const row=(Icon:LucideIcon,name:string,value:string|null,note:string,section?:string)=><li key={name} className={value?undefined:'is-none'}><span className="p-du-icon" aria-hidden="true"><Icon/></span><span><b>{name}</b><small>{note}</small></span>{value&&<strong className="p-mono">{value}</strong>}{section&&<button type="button" className="p-iconBtn" aria-label={`Ir a ${name}`} onClick={()=>onNavigate(section)}><ArrowRight aria-hidden="true"/></button>}</li>;
  return <section className="p-card p-du-uses"><header><div><h2>Para qué se usa</h2><p>Si lo cambiás, cambia todo esto. Tus ventas en pesos no se tocan.</p></div></header>
    <ul>
      {row(Boxes,'Costo de productos',products?products===1?'1 producto':`${count(products)} productos`:null,products?'Lo que cargaste en dólares se pasa a pesos cada noche':'No tenés costos en dólares','costos')}
      {row(Building2,'Gastos del mes',load.expensesUsd>0?dollars(load.expensesUsd):null,load.expensesUsd>0?'Por mes, en dólares':'No tenés gastos en dólares','configuracion')}
      {row(Plane,'Importaciones',imports.usd>0?dollars(imports.usd):null,imports.usd>0?'Lo que falta pagar. Lo pagado queda con el dólar de ese día':'No tenés pagos pendientes en dólares','importaciones')}
      {row(Wallet,'Cashflow',accounts.count>0?dollars(accounts.usd):null,accounts.count>0?'Los dólares que tenés guardados':'No cargaste ninguna cuenta en dólares','cashflow')}
    </ul>
    <p className="p-du-view">Si ponés el panel en dólares, todo se pasa con el dólar de hoy: es lo que valen hoy esos pesos.</p>
    {(ads||billing)&&<><h3>Otros dólares, que no cambian con este</h3><ul>
      {ads&&row(Megaphone,'Anuncios que pagás en dólares',ads.pesos>0?wholePesos(ads.pesos):null,adRate[ads.kind],'integraciones')}
      {billing&&row(Sparkles,'Tu plan de Rentia',null,billing==='shopify'?'Shopify lo cobra en dólares':'Con el dólar oficial del día del cobro','plan')}
    </ul></>}</section>;
}

const STEPS=[5,10,20,30],FIRST=5;
// «¿Y si el dólar sube?»: cuánto menos quedaría por mes, vendiendo lo mismo y sin tocar los precios.
export function DollarRise({load,rate}:{load:DollarLoad;rate:number}) {
  const [text,setText]=useState('10'),[all,setAll]=useState(false);
  const percent=parsePercent(text),ok=Number.isFinite(percent)&&percent>0&&percent<=500,rise=ok?dollarRise(load,rate,percent):null;
  if(!load.products.length&&!load.expensesUsd&&!load.adsPesos)return <section className="p-card p-du-rise"><header><div><h2>¿Y si el dólar sube?</h2><p>No tenés costos, gastos ni anuncios en dólares, así que tu ganancia no baja sola. Si tu proveedor te cobra en dólares, cargá esos costos en dólares y acá vas a ver cuánto te afecta.</p></div></header></section>;
  const parts=rise?[{name:'Productos',value:rise.products},{name:'Gastos del mes',value:rise.expenses},{name:'Anuncios',value:rise.ads}].filter(part=>part.value>0):[];
  const rows=rise?all?rise.rows:rise.rows.slice(0,FIRST):[],unsold=load.products.length>0&&!load.products.some(row=>row.units>0);
  return <section className="p-card p-du-rise"><header><div><h2>¿Y si el dólar sube?</h2><p>Si vendés lo mismo que en los últimos 30 días y no tocás tus precios.</p></div></header>
    <div className="p-du-steps"><div className="p-simChips" role="group" aria-label="Cuánto sube">{STEPS.map(step=><button type="button" key={step} className={percent===step?'p-on':undefined} aria-pressed={percent===step} onClick={()=>setText(String(step))}>{`${step} %`}</button>)}</div><span className="p-input"><input value={text} inputMode="decimal" aria-label="Otro porcentaje" onChange={event=>setText(event.target.value.replace(/[^\d.,]/g,''))}/><i>%</i></span></div>
    {!rise?<p className="p-sub">Poné un porcentaje, por ejemplo 10.</p>:<>
      <div className="p-du-loss"><span><small>{`Con el dólar a ${pesos(rate*(1+percent/100))}`}</small><b className="p-mono">{`${wholePesos(rise.total)} menos por mes`}</b></span>{parts.length>1&&<ul>{parts.map(part=><li key={part.name}><small>{part.name}</small><b className="p-mono">{wholePesos(part.value)}</b></li>)}</ul>}</div>
      {unsold&&<p className="p-sub">En los últimos 30 días no vendiste productos con el costo en dólares: abajo ves cuánto subiría cada uno.</p>}
      {rows.length>0&&<CardTable><table><thead><tr><th>Producto</th><th>Hoy te cuesta</th><th>Te costaría</th><th>Precio de venta</th><th>Menos por mes</th></tr></thead><tbody>{rows.map(row=><tr key={row.variantId}><td><b translate="no">{row.name}</b><small>{row.variant&&<span translate="no">{row.variant}</span>}<span>{salesChannelLabel(row.provider)}</span></small></td><td data-label="Hoy te cuesta">{wholePesos(row.cost)}</td><td data-label="Te costaría">{wholePesos(row.next)}</td><td data-label="Precio de venta" className={row.price>0&&row.next>=row.price?'p-neg':undefined}>{row.price>0?wholePesos(row.price):'—'}</td><td data-label="Menos por mes">{row.units>0?wholePesos(row.monthly):'Sin ventas'}</td></tr>)}</tbody></table></CardTable>}
      {!all&&rise.rows.length>FIRST&&<button type="button" className="p-linkBtn" onClick={()=>setAll(true)}>{`Ver los ${count(rise.rows.length)} productos`}</button>}
      <p className="p-sub">Es una estimación, antes de comisiones e impuestos.</p></>}</section>;
}

// Lo vendido, al dólar de hoy y con el dólar de cada día. Solo para comparar: el resto del panel usa el de hoy.
export function SalesCompared({sales,period}:{sales:SalesInDollars;period:string}) {
  const gap=sales.revenue.then?(sales.revenue.today/sales.revenue.then-1)*100:0;
  const column=(title:string,note:string,side:'today'|'then')=><div><b>{title}</b><small>{note}</small><dl><div><dt>Vendiste</dt><dd className="p-mono">{dollars(sales.revenue[side])}</dd></div><div><dt>Te quedó</dt><dd className="p-mono">{dollars(sales.profit[side])}</dd></div></dl></div>;
  return <section className="p-card p-du-sales"><header><div><h2>Tus ventas en dólares</h2><p>{period}</p></div></header>
    <div>{column('Con el dólar de hoy','Si guardaste los pesos, esto es lo que valen ahora','today')}{column('Con el dólar de cada día','Si fuiste comprando dólares a medida que vendías','then')}</div>
    <p>{Math.abs(gap)<.5?'En este período casi no hay diferencia.':gap<0?`Los pesos de tus ventas perdieron ${percentText(-gap)} contra el dólar.`:`Los pesos de tus ventas ganaron ${percentText(gap)} contra el dólar.`} <span>Es solo para comparar: el resto del panel usa el dólar de hoy.</span></p></section>;
}
