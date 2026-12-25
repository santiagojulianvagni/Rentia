'use client';

import { useMemo, useState } from 'react';
import { allocateProductAds, groupProducts, productAdRows, type CampaignAdInput, type ProductAdRow, type ProductSplit } from '../../lib/ad-allocation';
import { PgTip, ratio, verdictChip } from './ad-breakeven';
import '../../app/panel/area-publicidad.css';
import CardTable from './card-table';
import { roundTotals } from '../../lib/rounding';
import { useMoneyUnit } from '../../app/panel/shared';

type VariantRow=Parameters<typeof groupProducts>[0][number];
type Filter='todos'|'dejan'|'nocubren'|'sinpub';
const pct=(value:number|null)=>value===null?'—':`${(value*100).toFixed(1).replace('.',',')} %`;
const stateChip=(row:ProductAdRow):[string,string]=>row.state==='sin-publicidad'?['Sin publicidad','p-n']:row.state==='sin-margen'?['No deja margen','p-r']:row.state==='falta-costo'?['Falta costo','p-a']:verdictChip[row.state];

// Ganancia de cada producto después de restar la publicidad que le toca, con su ROAS mínimo para no perder.
export default function ProductAdProfit({rows,adSpend,campaigns,money,refundLoss=0}:{rows:VariantRow[];adSpend:number;campaigns:CampaignAdInput[];money:(value:number)=>string;refundLoss?:number}) {
  const moneyUnit=useMoneyUnit();
  const [split,setSplit]=useState<ProductSplit>('campanas');
  const [filter,setFilter]=useState<Filter>('todos');
  const [showIdle,setShowIdle]=useState(false);
  const grouped=useMemo(()=>groupProducts(rows),[rows]);
  const allocation=useMemo(()=>allocateProductAds(grouped.map(product=>({key:product.key,name:product.name,revenue:product.revenue})),campaigns,adSpend,split),[grouped,campaigns,adSpend,split]);
  const all=productAdRows(grouped,allocation.ads);
  const idle=(row:ProductAdRow)=>row.units<=0&&row.ads<=0;
  const hidden=all.filter(idle).length;
  const shown=all.filter(row=>(showIdle||!idle(row))&&(filter==='todos'||(filter==='dejan'&&row.final>=0&&row.ads>0)||(filter==='nocubren'&&row.final<0)||(filter==='sinpub'&&row.ads<=0)));
  const rule=split==='ventas'?`La publicidad del período (${money(adSpend)}) se reparte según cuánto vendió cada producto.`
    :allocation.matchedCampaigns?`${allocation.matchedCampaigns===1?'1 campaña nombra':`${allocation.matchedCampaigns} campañas nombran`} un producto: su gasto va a ese producto. El resto (${money(allocation.bySales)}) se reparte según cuánto vendió cada uno.`
    :'Ninguna campaña nombra un producto en su nombre: toda la publicidad se reparte según cuánto vendió cada uno.';
  // Repartida según ventas, cada producto queda con el mismo ROAS que la tienda (ventas ÷ publicidad): esa columna
  // no diría nada, así que muestra el margen después de publicidad de cada uno.
  const bySales=split==='ventas'&&adSpend>0,storeRoas=all.find(row=>row.roas!==null)?.roas??null;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">DESPUÉS DE PUBLICIDAD</span><h3>Ganancia por producto</h3></div></div>
    <div className="p-pg-splitRow">
      <div className="p-tabs">{([['todos','Todos'],['dejan','Dejan plata'],['nocubren','No cubren su publicidad'],['sinpub','Sin publicidad']] as [Filter,string][]).map(([key,label])=><button key={key} type="button" className={filter===key?'p-on':''} onClick={()=>setFilter(key)}>{label}</button>)}</div>
      <span className="p-pg-sub" style={{marginLeft:'auto'}}>Repartir la publicidad:</span>
      <div className="p-seg"><button type="button" className={split==='campanas'?'p-on':''} onClick={()=>setSplit('campanas')}>Según el nombre de la campaña</button><button type="button" className={split==='ventas'?'p-on':''} onClick={()=>setSplit('ventas')}>Según lo que vende cada uno</button></div>
    </div>
    <p className="p-pg-sub" style={{margin:'0 0 10px'}}>{rule}{allocation.unassigned>0?` Quedan ${money(allocation.unassigned)} sin repartir porque no hubo ventas.`:''}{bySales&&storeRoas!==null?` Así, todos los productos tienen el mismo ROAS que la tienda (${ratio(storeRoas)}): lo que cambia es el mínimo de cada uno.`:''}</p>
    <CardTable className="p-fit p-pg-prodTable"><table>
      <thead><tr><th>Producto</th><th className="p-r">Unidades</th><th className="p-r">Facturación</th><th className="p-r">Ganancia antes de publicidad</th>
        <th className="p-r p-pg-newCol" data-label="Publicidad"><PgTip label="Publicidad" title="De dónde sale">{rule} Es un reparto: no sabemos qué anuncio trajo cada venta.</PgTip></th>
        <th className="p-r p-pg-newCol">Ganancia final</th>
        <th className="p-r p-pg-newCol" data-label="ROAS mínimo para no perder"><PgTip label="ROAS mínimo para no perder" title="ROAS mínimo">Cuánto tiene que vender cada $ 1 de publicidad de este producto para no perder plata. Sale de su margen: cuanto más margen, más bajo.</PgTip></th>
        <th className="p-r p-pg-newCol" data-label={bySales?'Margen final':'Tu ROAS'}>{bySales?<PgTip label="Margen final" title="Margen final">De cada $ 100 que vendió el producto, cuánto queda después de su parte de la publicidad.</PgTip>:'Tu ROAS'}</th><th>Estado</th></tr></thead>
      <tbody>{shown.map(row=>{const [label,tone]=stateChip(row),view=roundTotals(row.before,row.ads,moneyUnit());return <tr key={row.key}>
        <td><b className="p-pg-prodName" title={row.name}>{row.name}</b><br/><small className="p-sub p-pg-prodSub">margen antes de publicidad {pct(row.margin)}</small><span className="p-keySm">Ganancia final <b className={`p-mono ${view.result<0?'p-neg':'p-pos'}`}>{money(view.result)}</b> <span className={`p-chip ${tone}`}>{label}</span></span></td>
        <td className="p-r p-mono">{row.units.toLocaleString('es-AR')}{row.variantsSold===1&&row.orders>0?<><br/><small className="p-sub">{row.orders.toLocaleString('es-AR')} {row.orders===1?'orden':'órdenes'}</small></>:null}</td>
        <td className="p-r p-mono">{money(row.revenue)}</td>
        <td className={`p-r p-mono ${row.before<0?'p-neg':''}`}>{money(view.before)}</td>
        <td className={`p-r p-mono p-pg-newCol ${row.ads>0?'p-neg':'p-pg-muted'}`}>{row.ads>0?`− ${money(view.minus)}`:money(0)}</td>
        <td className={`p-r p-mono p-pg-newCol p-pg-final ${view.result<0?'p-neg':'p-pos'}`}>{money(view.result)}</td>
        <td className="p-r p-mono p-pg-newCol">{row.complete?ratio(row.minRoas):'—'}</td>
        <td className={`p-r p-mono p-pg-newCol ${bySales&&row.revenue>0&&row.final<0?'p-neg':''}`}>{bySales?(row.revenue>0?pct(row.final/row.revenue):'—'):ratio(row.roas)}</td>
        <td><span className={`p-chip ${tone}`}>{label}</span></td>
      </tr>;})}{!shown.length&&<tr><td colSpan={9} className="p-empty">Ningún producto en este grupo.</td></tr>}</tbody>
    </table>{refundLoss>0&&<p className="p-pg-sub" style={{margin:0,padding:'10px 14px 0'}}>Pérdidas por devoluciones del período: <b className="p-mono p-neg">− {money(refundLoss)}</b>. No se reparten por producto: se restan del total, igual que en Órdenes.</p>}{hidden>0&&<p className="p-pg-sub" style={{margin:0,padding:'10px 14px'}}>{showIdle?`Mostrando ${hidden} ${hidden===1?'producto':'productos'} sin ventas en el período.`:`${hidden} ${hidden===1?'producto':'productos'} sin ventas en el período, ocultos.`} <button type="button" className="p-linkBtn" onClick={()=>setShowIdle(value=>!value)}>{showIdle?'Ocultarlos':'Mostrarlos'}</button></p>}</CardTable>
  </div>;
}
