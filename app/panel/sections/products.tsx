'use client';

import RpClamp from '../../../components/panel/rp-clamp';
import { useState } from 'react';
import { Search, Download } from 'lucide-react';
import { inCategory } from '../../../lib/categories';
import { CategorySummary, ProductAnalyticsRow, useMoney, useMoneyUnit, downloadCsv, TermHelp, EmptyData } from '../shared';
import ProductAdProfit from '../../../components/panel/product-ad-profit';
import { productTotals, type CampaignAdInput } from '../../../lib/ad-allocation';
import { roundAccount, roundTotals } from '../../../lib/rounding';
import CardTable from '../../../components/panel/card-table';

export function ProductAnalyticsSection({rows,period,syncing,onSync,adSpend=null,campaigns=[],refundLoss=0,initialFilter}:{initialFilter?:string;rows:ProductAnalyticsRow[];period:string;syncing:boolean;onSync:()=>void;adSpend?:number|null;campaigns?:CampaignAdInput[];refundLoss?:number}) {
  const money=useMoney();
  const moneyUnit=useMoneyUnit();
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState<'todos'|'ganancia'|'perdida'|'sin_ventas'>(initialFilter==='perdida'?'perdida':'todos');
  const [category,setCategory]=useState<string|null>(null);
  const filtered=rows.filter(row=>inCategory(row,category)&&`${row.product_name} ${row.sku||''}`.toLowerCase().includes(query.toLowerCase())&&(filter==='todos'||(filter==='ganancia'&&row.profit>0)||(filter==='perdida'&&row.profit<0)||(filter==='sin_ventas'&&row.units_sold===0))).sort((a,b)=>b.profit-a.profit||b.units_sold-a.units_sold||a.product_name.localeCompare(b.product_name,'es'));
  const revenue=rows.reduce((sum,row)=>sum+Number(row.revenue||0),0);
  const profit=rows.reduce((sum,row)=>sum+Number(row.profit||0),0);
  const units=rows.reduce((sum,row)=>sum+Number(row.units_sold||0),0);
  const margin=revenue?profit/revenue*100:0;
  // Con la publicidad: las pérdidas por devoluciones se restan antes de publicidad, igual que en Órdenes.
  const totals=productTotals(rows,adSpend||0,refundLoss),pct=(value:number)=>`${(value*100).toFixed(1).replace('.',',')} %`;
  const tiles=roundTotals(totals.beforeAds,adSpend||0,moneyUnit());
  const exportRows=()=>downloadCsv(
    `rentia-productos-${period.replace(' ','-')}.csv`,
    ['Producto','SKU','Unidades','Órdenes','Facturación','Costo producto','Envíos','Comisiones','Estado comisión','Impuestos','Costos adicionales','Costos totales','Ganancia','Margen'],
    say=>filtered.map(row=>[row.product_name,row.sku||'',row.units_sold,row.orders,row.revenue,row.product_cost,row.shipping_cost,row.commission_cost,say(row.commission_pending?'Pendiente':row.commission_estimated?'Estimada':'Exacta'),row.tax_cost,row.additional_cost,row.total_costs,row.profit,row.margin.toFixed(2)]),
  );
  const barColor=(margin:number)=>margin>25?'var(--green)':margin>0?'var(--amber)':'var(--coral)';
  return <>
    <div className="p-head"><div><div className="p-eyebrow">DATOS REALES</div><h1>Rentabilidad <em>por producto</em></h1><p>Resultados reales del período {period}, calculados por variante y SKU.</p></div></div>
    {rows.length?<>
      {/* Con la publicidad del período: facturación, ganancia antes de publicidad, publicidad y ganancia final (antes de gastos fijos). */}
      <div className="p-grid p-g4" style={{marginBottom:16}}>{(adSpend===null?[['Facturación',money(revenue),'',''],['Ganancia antes de publicidad',money(profit),profit<0?'p-neg':'p-pos',''],['Margen antes de publicidad',`${margin.toFixed(1).replace('.',',')}%`,'',''],['Unidades vendidas',units.toLocaleString('es-AR'),'','']]
        :[['Facturación',money(revenue),'',`${units.toLocaleString('es-AR')} unidades`],['Ganancia antes de publicidad',money(tiles.before),tiles.before<0?'p-neg':'',totals.refunds>0?`margen ${pct(totals.margin)} · incluye ${money(-totals.refunds)} de devoluciones`:`margen ${pct(totals.margin)}`],['Publicidad del período',money(-tiles.minus+0),adSpend>0?'p-neg':'','todas las plataformas'],['Ganancia final',money(tiles.result),tiles.result<0?'p-neg':'',revenue?`margen final ${pct(totals.finalMargin)} · antes de gastos fijos`:'antes de gastos fijos']]).map(([label,value,tone,detail],index)=><div className={`p-card p-kpi p-reveal ${label==='Ganancia final'?(tone?'p-tone-r':'p-hero'):''}`} style={{'--i':index} as React.CSSProperties} key={label}><small>{label}</small><b className={`p-mono ${tone}`}>{value}</b>{detail&&<span className="p-sub" style={{fontSize:11.5}}>{detail}</span>}</div>)}</div>
      {adSpend!==null&&<ProductAdProfit rows={rows} adSpend={adSpend} campaigns={campaigns} refundLoss={totals.refunds} money={value=>money(value)}/>}
      <CategorySummary rows={rows} money={value=>money(value)} selected={category} onSelect={setCategory}/>
      {adSpend!==null&&<div className="p-cardHead" style={{marginTop:6}}><div><span className="p-eyebrowS">POR VARIANTE Y SKU</span><h3>Detalle antes de publicidad</h3></div></div>}
      <div className="p-toolbar"><label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar producto o SKU" aria-label="Buscar producto o SKU"/></label><div className="p-tabs">{([['todos','Todos'],['ganancia','Con ganancia'],['perdida','Con pérdida'],['sin_ventas','Sin ventas']] as const).map(([id,label])=><button type="button" key={id} className={filter===id?'p-on':''} onClick={()=>setFilter(id)}>{label}</button>)}</div><button type="button" className="p-btn" style={{marginLeft:'auto'}} onClick={exportRows}><Download className="p-i" aria-hidden="true"/>Exportar CSV</button></div>
      <CardTable className="p-fit p-reveal"><table><thead><tr><th data-label="Producto / SKU">Producto / SKU <TermHelp term="SKU"/></th><th className="p-r">Unidades</th><th className="p-r">Facturación</th><th className="p-r">Costo unit.</th><th className="p-r" data-label="Comisiones">Comisiones <TermHelp term="Comisiones"/></th><th className="p-r">Costos totales</th><th className="p-r">Ganancia antes de publicidad</th><th>Margen</th></tr></thead>
        <tbody>{filtered.map(row=><tr key={row.variant_id}>
          <td><RpClamp text={row.product_name}/><br/><small className="p-sub">{row.sku||`Variante ${row.external_variant_id}`}</small>{row.units_sold>0&&<span className="p-keySm">Ganancia <b className={`p-mono ${row.profit<0?'p-neg':'p-pos'}`}>{money(row.profit,row.currency)}</b> · {row.margin.toFixed(1).replace('.',',')}%</span>}</td>
          <td className="p-r p-mono">{row.units_sold.toLocaleString('es-AR')}<br/><small className="p-sub">{row.orders.toLocaleString('es-AR')} {row.orders===1?'orden':'órdenes'}</small></td><td className="p-r p-mono">{money(row.revenue,row.currency)}</td>
          <td className="p-r p-mono">{row.effective_cost?money(row.effective_cost,row.currency):<span className="p-chip p-a">Sin costo</span>}</td>
          <td className="p-r p-mono">{row.commission_pending&&row.commission_cost===0?<span className="p-chip p-a">Pendiente</span>:money(row.commission_cost,row.currency)}{row.commission_pending&&row.commission_cost>0?<><br/><small className="p-sub">Parcial</small></>:row.commission_estimated?<><br/><small className="p-sub">Estimada</small></>:null}</td>
          <td className="p-r p-mono">{money(roundAccount(row.revenue,[row.total_costs],row.profit,moneyUnit(row.currency)).costs[0],row.currency)}</td>
          <td className={`p-r p-mono ${row.profit<0?'p-neg':'p-pos'}`}>{money(row.profit,row.currency)}</td>
          <td>{row.units_sold?<div className="p-mbar"><span><i style={{width:`${Math.max(0,Math.min(100,row.margin*2))}%`,background:barColor(row.margin)}}/></span>{row.margin.toFixed(1).replace('.',',')}%</div>:'—'}</td>
        </tr>)}{!filtered.length&&<tr><td colSpan={8} className="p-empty">No hay productos para este filtro.</td></tr>}</tbody>
      </table></CardTable>
    </>:<EmptyData syncing={syncing} onSync={onSync}/>}
  </>;
}

// Inventario: vive en components/panel/inventory.tsx (estados, plata en stock y pedido sugerido).
export { InventorySection } from '../../../components/panel/inventory';

