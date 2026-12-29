'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Download, Search } from 'lucide-react';
import { NO_CATEGORY } from '../../../lib/categories';
import { AD_FLOOR, buildProducts, productChange, productState, sortProducts, withAds, type AdSplit, type ProductAds, type ProductGroup, type ProductSort } from '../../../lib/product-profit';
import { productBook } from '../../../lib/product-book';
import { productTotals } from '../../../lib/ad-allocation';
import { comparisonBase, previousPeriodName } from '../../../lib/period-compare';
import { roundTotals } from '../../../lib/rounding';
import { fileNameIn, panelLanguage, sayIn } from '../../../lib/download-language';
import { xlsxBook } from '../../../lib/xlsx-file';
import type { StockLink } from '../../../lib/inventory-plan';
import { NoBasePill } from '../../../components/panel/compare-pill';
import ProductTable from '../../../components/panel/product-table';
import ProductIdle from '../../../components/panel/product-idle';
import RpSelect from '../../../components/panel/rp-select';
import { count, percent } from '../../../components/panel/product-parts';
import { CategorySummary, ProductAnalyticsRow, useMoney, useMoneyUnit, EmptyData } from '../shared';
import '../area-publicidad.css';
import '../area-productos.css';

type Filter='todos'|'dejan'|'pierden';
type Previous={totals:{totalOrders:number;totalRevenue:number}|null|undefined;period?:{start:string;end:string};ads:ProductAds|null};
type Compare={query:string;rows:ProductAnalyticsRow[];lastSales:Record<string,string>};
const SORTS:[ProductSort,string][]=[['final','Lo que te quedó'],['revenue','Facturación'],['units','Unidades'],['margin','Margen'],['ads','Publicidad'],['change','Cambio contra el anterior']];
const NO_LINKS:StockLink[]=[];
// Un producto pierde si no le quedó plata o si en alguna publicación vendió por menos de lo que le cuesta.
const loses=(item:ProductGroup)=>item.final<0||item.rows.some(row=>row.units_sold>0&&row.profit<0);

// previousRows: el período anterior ya calculado (la demo de la página). En el panel se pide con compareQuery.
export function ProductAnalyticsSection({rows,links=NO_LINKS,period,syncing,onSync,ads=null,previous,compareQuery,refreshKey,previousRows,refundLoss=0,initialFilter,onNavigate}:{rows:ProductAnalyticsRow[];links?:StockLink[];period:string;syncing:boolean;onSync:()=>void;ads?:ProductAds|null;previous?:Previous;compareQuery?:string;refreshKey?:unknown;previousRows?:ProductAnalyticsRow[];refundLoss?:number;initialFilter?:string;onNavigate?:(section:string)=>void}) {
  const money=useMoney(),moneyUnit=useMoneyUnit(),unit=moneyUnit();
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState<Filter>(initialFilter==='perdida'?'pierden':'todos');
  const [category,setCategory]=useState<string|null>(null);
  const [split,setSplit]=useState<AdSplit>('campanas');
  const [order,setOrder]=useState<{by:ProductSort;ascending:boolean}>({by:'final',ascending:initialFilter==='perdida'});
  const [fetched,setFetched]=useState<Compare|null>(null);
  const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
  useEffect(()=>{
    if(!compareQuery)return;
    const controller=new AbortController();
    void fetch(`/api/products/compare?${compareQuery}`,{signal:controller.signal}).then(response=>response.ok?response.json() as Promise<{products:ProductAnalyticsRow[];lastSales:Record<string,string>}>:null)
      .then(data=>{if(data&&!controller.signal.aborted)setFetched({query:compareQuery,rows:data.products.filter(row=>!row.rentia_archived),lastSales:data.lastSales});}).catch(()=>undefined);
    return()=>controller.abort();
  },[compareQuery,refreshKey]);
  // Lo del período que se eligió antes no sirve para comparar con el de ahora.
  const beforeRows=previousRows??(fetched&&fetched.query===compareQuery?fetched.rows:null),base=comparisonBase(previous?.totals);
  const {products,store,meli}=useMemo(()=>withAds(buildProducts(rows,links),ads,split),[rows,links,ads,split]);
  const before=useMemo(()=>beforeRows&&base==='si'?new Map(withAds(buildProducts(beforeRows,links),previous?.ads??null,split).products.map(item=>[item.key,item])):null,[beforeRows,base,links,previous?.ads,split]);
  const changes=useMemo(()=>new Map(products.map(item=>[item.key,before?productChange(item,before.get(item.key)):null])),[products,before]);
  const changeOf=(item:ProductGroup)=>changes.get(item.key)||null;
  const active=products.filter(item=>item.units>0||item.ads>=1),idle=products.filter(item=>item.units<=0&&item.ads<1);
  const matches=(item:ProductGroup)=>(!category||(category===NO_CATEGORY?!item.categories.length:item.categories.includes(category)))&&[...item.names,...item.rows.map(row=>row.sku||'')].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  const listed=active.filter(matches),groups:Record<Filter,ProductGroup[]>={todos:listed,dejan:listed.filter(item=>!loses(item)),pierden:listed.filter(loses)};
  const shown=sortProducts(groups[filter],order.by,order.ascending,item=>changeOf(item)?.final??null);
  // Tocar la misma columna da vuelta el orden; una nueva arranca de mayor a menor.
  const sortBy=(by:ProductSort)=>setOrder(current=>({by,ascending:current.by===by?!current.ascending:false}));

  const adSpend=ads?ads.store.total+ads.meli.total:0,totals=productTotals(rows,adSpend,refundLoss),tiles=roundTotals(totals.beforeAds,adSpend,unit),revenue=totals.revenue,units=products.reduce((sum,item)=>sum+item.units,0);
  const sellsOnMeli=products.some(item=>item.channels.some(channel=>channel.provider==='mercadolibre'&&channel.units>0));
  const unassigned=store.unassigned+meli.unassigned;
  const kpis:Array<[string,string,string,string]>=[['Facturación',money(revenue),'',units===1?'1 unidad':`${count(units)} unidades`],
    [ads?'Ganancia antes de publicidad':'Ganancia',money(tiles.before),tiles.before<0?'p-neg':'',totals.refunds>0?`margen ${percent(totals.margin)} · incluye ${money(-totals.refunds)} de devoluciones`:`margen ${percent(totals.margin)}`],
    ...(ads?[['Publicidad del período',money(-tiles.minus+0),adSpend>0?'p-neg':'','todas las plataformas'],['Te quedó',money(tiles.result),tiles.result<0?'p-neg':'',revenue?`margen final ${percent(totals.finalMargin)} · antes de gastos fijos`:'antes de gastos fijos']] as Array<[string,string,string,string]>:[])];
  async function exportBook() {
    setExporting(true);setExportError('');
    try {
      const language=panelLanguage(),say=await sayIn(language),sorted=[...sortProducts([...shown,...(filter==='todos'?idle.filter(matches):[])],order.by,order.ascending,item=>changeOf(item)?.final??null)];
      const url=URL.createObjectURL(new Blob([xlsxBook(productBook(sorted,changeOf,say))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
      link.href=url;link.download=fileNameIn('rentia-productos.xlsx',language,say);document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setExportError('No pudimos armar el Excel. Probá de nuevo.');}
    finally{setExporting(false);}
  }
  const previousName=previousPeriodName(previous?.period);
  return <>
    <div className="p-head"><div><div className="p-eyebrow">DATOS REALES</div><h1>Rentabilidad <em>por producto</em></h1><p>{`Qué te dejó cada producto, sumando todos tus canales. Período: ${period}.`}</p></div></div>
    {rows.length?<>
      <div className={`p-grid p-pd-kpis ${ads?'p-g4':'p-g2'}`} style={{marginBottom:16}}>{kpis.map(([label,value,tone,detail],index)=><div className={`p-card p-kpi p-reveal ${label==='Te quedó'?(tone?'p-tone-r':'p-hero'):''}`} style={{'--i':index} as CSSProperties} key={label}><small>{label}</small><b className={`p-mono ${tone}`}>{value}</b><span className="p-sub" style={{fontSize:11.5}}>{detail}</span></div>)}</div>
      <div className="p-card p-reveal p-pd-main">
        <div className="p-cardHead"><div><span className="p-eyebrowS">TUS PRODUCTOS</span><h3>Cuánto te dejó cada uno</h3><span className="p-sub">Tocá un producto para ver en qué se va la plata y cómo le va en cada canal.</span></div>
          <button type="button" className="p-btn p-small" disabled={exporting} onClick={()=>void exportBook()}><Download className="p-i" aria-hidden="true"/><span>{exporting?'Armando el Excel…':'Descargar Excel'}</span></button></div>
        {exportError&&<p className="p-note p-warn" role="alert">{exportError}</p>}
        <div className="p-toolbar p-pd-tools"><label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar producto o SKU" aria-label="Buscar producto o SKU"/></label>
          <div className="p-tabs">{([['todos','Todos'],['dejan','Dejan plata'],['pierden','Pierden plata']] as const).map(([id,label])=><button type="button" key={id} className={filter===id?'p-on':''} aria-pressed={filter===id} onClick={()=>setFilter(id)}><span>{label}</span> <b>{groups[id].length}</b></button>)}</div>
          <div className="p-pd-order"><span>Ordenar por</span><RpSelect value={order.by} aria-label="Ordenar por" onChange={event=>setOrder({by:event.target.value as ProductSort,ascending:false})}>{SORTS.filter(([id])=>(id!=='ads'||ads)&&(id!=='change'||before)).map(([id,label])=><option key={id} value={id}>{label}</option>)}</RpSelect></div></div>
        {category&&<div className="p-pd-cat"><span>Solo de la categoría</span> <b translate="no">{category}</b> <button type="button" className="p-linkBtn" onClick={()=>setCategory(null)}>Ver todas</button></div>}
        <ProductTable products={shown} changeOf={changeOf} previousName={previousName} comparing={Boolean(before)} withAds={Boolean(ads)} sort={order.by} ascending={order.ascending} onSort={sortBy} money={value=>money(value)} unit={unit}/>
        <div className="p-pd-foot">
          {previous?.totals&&base==='no'&&<p><NoBasePill previous={previous.totals} who={previousName}/></p>}
          {ads&&adSpend>0&&<>
            <p><span>{split==='ventas'?'La publicidad se reparte según cuánto vendió cada producto.':store.matched+meli.matched>0?`Si una campaña nombra un producto, su gasto va a ese producto. El resto (${money(store.general+meli.general)}) se reparte según cuánto vendió cada uno.`:'Ninguna campaña nombra un producto: la publicidad se reparte según cuánto vendió cada uno.'}</span>{' '}<span>{!sellsOnMeli?'':meli.total>0&&store.total>0?'La de Mercado Libre va solo a lo que vendés ahí, y el resto, a lo que vendés en tu tienda.':meli.total<=0?'Es toda publicidad que lleva a tu tienda, así que a lo que vendés en Mercado Libre no se le carga nada.':''}</span>{unassigned>=1&&<> <span>{`Quedan ${money(unassigned)} sin repartir porque no hubo ventas.`}</span></>}</p>
            {active.some(item=>productState(item)==='sin-publicidad')&&<p>{`“Sin publicidad propia” quiere decir que le tocó menos del ${AD_FLOOR*100} % de lo que vendió.`}</p>}
            <div className="p-seg"><button type="button" className={split==='campanas'?'p-on':''} aria-pressed={split==='campanas'} onClick={()=>setSplit('campanas')}>Según el nombre de la campaña</button><button type="button" className={split==='ventas'?'p-on':''} aria-pressed={split==='ventas'} onClick={()=>setSplit('ventas')}>Según lo que vende cada uno</button></div>
          </>}
          {totals.refunds>0&&<p>{`Las pérdidas por devoluciones (${money(totals.refunds)}) no se reparten por producto: se restan del total, igual que en Órdenes.`}</p>}
        </div>
      </div>
      <ProductIdle products={idle.filter(matches)} lastSales={fetched?.lastSales||null} money={value=>money(value)} onInventory={onNavigate?()=>onNavigate('inventario'):undefined}/>
      <CategorySummary rows={products.map(item=>({categories:JSON.stringify(item.categories),revenue:item.revenue,profit:item.final,units_sold:item.units}))} money={value=>money(value)} selected={category} onSelect={setCategory}/>
    </>:<EmptyData syncing={syncing} onSync={onSync}/>}
  </>;
}

// Inventario: vive en components/panel/inventory.tsx (estados, plata en stock y pedido sugerido).
export { InventorySection } from '../../../components/panel/inventory';
