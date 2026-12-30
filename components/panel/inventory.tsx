'use client';

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { DEFAULT_PLAN, PACE_DAYS, dayFromToday, inventoryTotals, type PlanSettings, type StockLink } from '../../lib/inventory-plan';
import { fileNameIn, panelLanguage, sayIn } from '../../lib/download-language';
import type { ImportRecord } from '../../lib/imports';
import { argentinaDay } from '../../lib/local-date';
import { stockOrderPayment, type PlannedPayment } from '../../lib/planned-payments';
import { stockBook } from '../../lib/stock-book';
import { stockDepots } from '../../lib/stock-depots';
import { saleCostsByChannel } from '../../lib/stock-exit';
import { stockHistory, type StockDay } from '../../lib/stock-history';
import { incomingUnits, type Incoming, type ProductSupplier, type StockOrder } from '../../lib/stock-orders';
import { comboQuestions, overOffered, packSuggestions } from '../../lib/stock-packs';
import type { StockPace } from '../../lib/stock-pace';
import type { StockLocation } from '../../lib/stock-places';
import { DEFAULT_STOCK_PLAN, buildStockPlan, leadOf, plannedStock, type Planned, type StockPlan } from '../../lib/stock-plan';
import { inFilter, sortStock, stockItems, type StockFilter, type StockItem, type StockSort } from '../../lib/stock-view';
import { xlsxBook } from '../../lib/xlsx-file';
import StockDepots from './stock-depots';
import StockDetail from './stock-detail';
import StockHistory from './stock-history';
import StockOrderBuilder from './stock-order';
import StockOver from './stock-over';
import StockPacks from './stock-packs';
import StockTable from './stock-table';
import { count } from './product-parts';
import { dayText, durText, orderText } from './stock-text';
import { AccessContext, EmptyData, useMoney, type ProductAnalyticsRow } from '../../app/panel/shared';
import { useSeesProfit } from '../../app/panel/shared';
import '../../app/panel/area-operacion.css';
import '../../app/panel/area-productos.css';
import '../../app/panel/area-inventario.css';

// Inventario: cuánta plata tenés en stock, cuánta está parada, qué sobra y cuándo y cuánto pedir. El ritmo sale siempre
// de los últimos 30 días (se piden aparte), así el estado no cambia si elegís "7 días" arriba.
type Item=StockItem<ProductAnalyticsRow>;
type Tab='stock'|'pedido'|'depositos'|'packs';
type Pace={products:ProductAnalyticsRow[];stockLocations?:StockLocation[];stockPlan?:StockPlan};
const OLD_PLAN_KEY='rentia-inventory-plan',SAVE_AFTER=700;
const FILTERS:[StockFilter,string][]=[['todos','Todos'],['pedir','Para pedir'],['sobre','Stock de más'],['sinmov','Sin movimiento']];
const getJson=<T,>(url:string)=>fetch(url,{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<T>:null).catch(()=>null);
const send=(url:string,method:string,body:unknown,keepalive=false)=>fetch(url,{method,keepalive,headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(response=>response.ok?response.json():Promise.reject(new Error(String(response.status))));
// Antes estos tiempos quedaban en cada navegador: si había algo elegido, se pasa una vez a la cuenta.
function oldPlan():PlanSettings|null {
  try {
    const raw=window.localStorage.getItem(OLD_PLAN_KEY);if(!raw)return null;
    const saved=JSON.parse(raw) as Partial<PlanSettings>,within=(value:unknown,min:number,max:number,base:number)=>Number.isInteger(value)?Math.max(min,Math.min(max,Number(value))):base;
    return {leadDays:within(saved.leadDays,1,365,DEFAULT_PLAN.leadDays),safetyDays:within(saved.safetyDays,0,90,DEFAULT_PLAN.safetyDays),coverDays:within(saved.coverDays,7,365,DEFAULT_PLAN.coverDays)};
  } catch {return null;}
}

type Props={initialFilter?:string;rows:ProductAnalyticsRow[];period:string;periodDays?:number;syncing:boolean;onSync:()=>void;adsStopped?:boolean;onLinksChange?:(links:StockLink[])=>void;onIncomingChange?:(incoming:Incoming[])=>void;onPlanChange?:(plan:StockPlan)=>void};
export function InventorySection({rows,periodDays,syncing,onSync,adsStopped=false,onLinksChange,onIncomingChange,onPlanChange,initialFilter}:Props) {
  const money=useMoney(),canManage=useContext(AccessContext);
  const [recent,setRecent]=useState<Pace|null>(null);
  const [paceError,setPaceError]=useState(false);
  const [yearRows,setYearRows]=useState<ProductAnalyticsRow[]|null>(null);
  const [tab,setTab]=useState<Tab>(initialFilter==='packs'?'packs':'stock');
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState<StockFilter>(initialFilter==='sinmov'||initialFilter==='pedir'?initialFilter:'todos');
  const [sort,setSort]=useState<StockSort>('estado'),[ascending,setAscending]=useState(false);
  const [now,setNow]=useState(0);
  const [links,setLinks]=useState<StockLink[]>([]);
  // Cómo compra la tienda: tiempos, proveedores, pedidos en camino e importaciones. loaded: llegó todo y se puede editar.
  const [loaded,setLoaded]=useState(false);
  const [settings,setSettings]=useState<PlanSettings>(DEFAULT_PLAN);
  const [settingsError,setSettingsError]=useState(false);
  const [suppliers,setSuppliers]=useState<ProductSupplier[]>([]);
  const [orders,setOrders]=useState<StockOrder[]>([]);
  const [imports,setImports]=useState<ImportRecord[]>([]);
  const [payments,setPayments]=useState<PlannedPayment[]>([]);
  const [pace,setPace]=useState<StockPace|null>(null);
  const [history,setHistory]=useState<StockDay[]|null>(null);
  const [busy,setBusy]=useState<string|null>(null),[failed,setFailed]=useState<string|null>(null);

  // Se guarda un momento después de escribir, o al salir de la sección.
  const pending=useRef<{next:PlanSettings;timer:number}|null>(null);
  const flush=useCallback((leaving=false)=>{
    const waiting=pending.current;if(!waiting)return;
    window.clearTimeout(waiting.timer);pending.current=null;
    send('/api/inventory','PUT',waiting.next,leaving).then(()=>{try{window.localStorage.removeItem(OLD_PLAN_KEY);}catch{/* sin guardado */}if(!leaving)setSettingsError(false);}).catch(()=>{if(!leaving)setSettingsError(true);});
  },[]);
  const saveSettings=useCallback((next:PlanSettings)=>{
    setSettings(next);
    if(pending.current)window.clearTimeout(pending.current.timer);
    pending.current={next,timer:window.setTimeout(()=>flush(),SAVE_AFTER)};
  },[flush]);
  useEffect(()=>()=>flush(true),[flush]);

  useEffect(()=>{
    let cancelled=false;
    queueMicrotask(()=>{if(!cancelled)setNow(Date.now());});
    getJson<{links?:StockLink[]}>('/api/products/stock-links').then(body=>{if(!cancelled&&body?.links)setLinks(body.links);});
    getJson<{payments?:PlannedPayment[]}>('/api/cashflow/planned').then(body=>{if(!cancelled&&body?.payments)setPayments(body.payments);});
    Promise.all([getJson<{settings:PlanSettings|null;pace:StockPace;history:StockDay[]}>('/api/inventory'),getJson<{orders?:StockOrder[];suppliers?:ProductSupplier[]}>('/api/products/orders'),getJson<{imports?:ImportRecord[]}>('/api/imports')]).then(([own,buying,imported])=>{
      if(cancelled)return;
      if(own){setPace(own.pace);setHistory(own.history);if(own.settings)setSettings(own.settings);}
      if(buying?.orders)setOrders(buying.orders);
      if(buying?.suppliers)setSuppliers(buying.suppliers);
      if(imported?.imports)setImports(imported.imports);
      if(!own||!buying||!imported)return;
      setLoaded(true);
      const before=own.settings||!canManage?null:oldPlan();
      if(before)saveSettings(before);
    });
    return ()=>{cancelled=true;};
  },[canManage,saveSettings]);

  // Se vuelve a pedir solo cuando cambian los datos (no en cada render del panel).
  const refresh=`${rows.length}:${rows.reduce((sum,row)=>sum+Number(row.stock||0)+row.units_sold,0)}`;
  useEffect(()=>{
    let cancelled=false;
    fetch(`/api/products/analytics?days=${PACE_DAYS}`,{cache:'no-store'}).then(response=>response.ok?response.json():Promise.reject(new Error('pace'))).then((data:Pace)=>{if(!cancelled)setRecent({...data,products:(data.products||[]).filter(row=>!row.rentia_archived)});}).catch(()=>{if(!cancelled)setPaceError(true);});
    return ()=>{cancelled=true;};
  },[refresh]);

  const source=recent?.products||(paceError?rows:null);
  // Si no se pudieron traer los 30 días, el ritmo sale del período elegido: se divide por sus días.
  const paceDays=recent?PACE_DAYS:periodDays&&periodDays>0?periodDays:PACE_DAYS;
  const today=dayFromToday(0,now);
  const plan=useMemo(()=>loaded?buildStockPlan(settings,suppliers,imports):recent?.stockPlan||DEFAULT_STOCK_PLAN,[loaded,settings,suppliers,imports,recent]);
  useEffect(()=>{if(loaded)onPlanChange?.(plan);},[loaded,plan,onPlanChange]);
  const incoming=useMemo(()=>incomingUnits(orders,imports,today),[orders,imports,today]);
  const planned=useMemo(()=>plannedStock(source||[],links,incoming,plan,paceDays),[source,links,incoming,plan,paceDays]);
  const profit=useSeesProfit(),totals=useMemo(()=>inventoryTotals(planned),[planned]);
  const over=useMemo(()=>overOffered(source||[],links),[source,links]);
  const toReview=useMemo(()=>packSuggestions(source||[],links).length,[source,links]),questions=useMemo(()=>comboQuestions(source||[],links).length,[source,links]);
  const hasDepots=useMemo(()=>stockDepots(source||[],links,recent?.stockLocations||[],{paceDays}).depots.length>1,[source,links,recent,paceDays]);

  // Lo que cuesta vender en cada canal sale de los últimos 30 días. Si un canal con plata parada no vendió, del último año.
  const monthCosts=useMemo(()=>saleCostsByChannel(source||[]),[source]);
  const needYear=totals.dead.some(row=>!monthCosts.has(row.provider));
  useEffect(()=>{
    if(!needYear||yearRows)return;
    let cancelled=false;
    getJson<{products?:ProductAnalyticsRow[]}>('/api/products/analytics?days=365').then(body=>{if(!cancelled&&body?.products)setYearRows(body.products);});
    return ()=>{cancelled=true;};
  },[needYear,yearRows]);
  const costs=useMemo(()=>new Map([...saleCostsByChannel(yearRows||[]),...monthCosts]),[yearRows,monthCosts]);
  const items=useMemo(()=>stockItems(source||[],planned,links,pace,costs,today),[source,planned,links,pace,costs,today]);

  const matches=(item:Item)=>`${item.row.product_name} ${item.row.sku||''} ${item.row.linkedStock.map(linked=>linked.name).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase());
  const shown=sortStock(items.filter(item=>inFilter(item,filter)&&matches(item)),sort,ascending);
  const onSort=(next:StockSort)=>{if(next!==sort){setSort(next);setAscending(false);}else if(!ascending)setAscending(true);else {setSort('estado');setAscending(false);}};
  const best=[...planned].filter(row=>row.plan.rate>0).sort((a,b)=>b.plan.rate-a.plan.rate)[0]?.product_name||null;
  const lateOrders=orders.filter(order=>!order.receivedAt&&order.expectedAt&&order.expectedAt<today).length;
  const past=stockHistory(history||[],{value:totals.value,units:totals.units,deadValue:totals.deadValue},today);
  const orderDate=(row:Planned<ProductAnalyticsRow>)=>dayFromToday(Math.max(0,row.plan.daysToOrder??0),now);

  // Un toque: anota el pago del pedido (unidades × costo) en el Cashflow para el día en que se pide.
  async function annotate(row:Planned<ProductAnalyticsRow>) {
    const payment=stockOrderPayment({productName:row.product_name,variantId:row.variant_id,units:row.plan.orderQty,unitCost:row.plan.cost,date:orderDate(row),dailyUnits:row.plan.rate});
    if(!payment)return;
    const key=`pago:${row.variant_id}`;setBusy(key);setFailed(null);
    try{const body=await send('/api/cashflow/planned','POST',payment) as {payment:PlannedPayment};setPayments(list=>[...list,body.payment]);}catch{setFailed(key);}finally{setBusy(null);}
  }
  async function unannotate(payment:PlannedPayment) {
    const key=`pago:${payment.variantId}`;setBusy(key);setFailed(null);
    try{await send('/api/cashflow/planned','DELETE',{id:payment.id});setPayments(list=>list.filter(item=>item.id!==payment.id));}catch{setFailed(key);}finally{setBusy(null);}
  }
  function payButton(row:Planned<ProductAnalyticsRow>) {
    const existing=payments.find(item=>item.variantId===row.variant_id),key=`pago:${row.variant_id}`,when=orderText(row.plan,now);
    if(existing)return <span className="p-op-paid"><span>{existing.date<=today?`Anotado en el Cashflow: ${money(existing.amount)} para hoy`:`Anotado en el Cashflow: ${money(existing.amount)} el ${dayText(existing.date)}`}</span>{canManage&&<> · <button type="button" className="p-linkBtn" disabled={busy===key} onClick={()=>void unannotate(existing)}>Quitar</button></>}</span>;
    if(!canManage||!row.plan.orderQty)return null;
    return <span className="p-op-payWrap"><button type="button" className="p-btn p-small p-primary" disabled={busy===key} onClick={()=>void annotate(row)}>{when===null?`Anotar el pago en el Cashflow · ${money(row.plan.orderValue)} hoy`:`Anotar el pago en el Cashflow · ${money(row.plan.orderValue)} el ${when}`}</button>{failed===key&&<small className="p-op-payError" role="alert">No se pudo anotar. Probá de nuevo.</small>}</span>;
  }

  const supplierOf=new Map(suppliers.map(item=>[item.variantId,item]));
  const matesOf=(variantId:number)=>{const name=supplierOf.get(variantId)?.supplier;return name?suppliers.filter(item=>item.variantId!==variantId&&item.supplier===name):[];};
  async function saveLead(variantId:number,leadDays:number|null,everyone:boolean) {
    const own=supplierOf.get(variantId)||{variantId,supplier:null,boxSize:1,leadDays:null};
    try{const body=await send('/api/products/suppliers','PUT',{items:[own,...everyone?matesOf(variantId):[]].map(item=>({...item,leadDays}))}) as {suppliers:ProductSupplier[]};setSuppliers(body.suppliers);return true;}catch{return false;}
  }
  async function download() {
    const language=panelLanguage(),say=await sayIn(language);
    const book=stockBook(sortStock(items,'estado',false),{plan,suppliers:new Map(suppliers.map(item=>[item.variantId,item.supplier])),over,history:past.days,orderOn:item=>orderDate(item.row),lastSale:item=>item.pace?.last?argentinaDay(item.pace.last):null},say);
    const url=URL.createObjectURL(new Blob([xlsxBook(book)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})),link=document.createElement('a');
    link.href=url;link.download=fileNameIn('rentia-inventario.xlsx',language,say);document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  const next=totals.next,nextWhen=next?orderText(next.plan,now):null,tabs:[Tab,string,number][]=[['stock','Tu stock',0],['pedido','Armar pedido',lateOrders],...(hasDepots?[['depositos','Depósitos',0] as [Tab,string,number]]:[]),['packs','Combos y packs',toReview+questions]];
  return <>
    <div className="p-head"><div><div className="p-eyebrow">DATOS REALES</div><h1>Inventario</h1><p>{profit?'Cuánta plata tenés en stock, qué está parado, qué sobra y cuándo te conviene pedir.':'Cuánto stock tenés, qué está parado, qué sobra y cuándo conviene pedir.'} El ritmo de venta se calcula con los últimos {PACE_DAYS} días.</p></div></div>
    {!rows.length&&!planned.length?<EmptyData syncing={syncing} onSync={onSync}/>
    :!source?<div className="p-empty">Calculando el ritmo de los últimos {PACE_DAYS} días…</div>
    :<>
      <div className="p-tabs p-op-invTabs" role="group" aria-label="Partes de Inventario">{tabs.map(([id,label,badge])=><button type="button" key={id} className={tab===id?'p-on':''} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}{badge>0&&<span className="p-op-tabCount">{badge}</span>}</button>)}</div>
      {tab==='packs'?<StockPacks rows={source} links={links} canManage={canManage} onLinks={changed=>{setLinks(changed);onLinksChange?.(changed);}}/>
      :tab==='depositos'?<StockDepots rows={source} links={links} locations={recent?.stockLocations||[]} paceDays={paceDays}/>
      :tab==='pedido'?<StockOrderBuilder rows={planned} suppliers={suppliers} orders={orders} canManage={canManage&&loaded} settings={settings} settingsError={settingsError} onSettings={saveSettings} leadFor={id=>leadOf(plan,id)} now={now} onSuppliers={setSuppliers} onOrders={(changed,paid)=>{setOrders(changed);if(paid)setPayments(paid);onIncomingChange?.(incomingUnits(changed,imports,today));}}/>:<>
      <div className="p-grid p-g4 p-iv-kpis">
        <div className="p-card p-kpi p-reveal"><small>{profit?'Valor de tu stock':'Tu stock'}</small><b className="p-mono">{profit?money(totals.value):`${count(totals.units)} u.`}</b><span className="p-sub">{!profit?`En ${count(planned.filter(row=>(row.plan.stock||0)>0).length)} productos`:<><span>{`Al costo · ${count(totals.units)} unidades`}</span>{totals.missingCost>0&&<> · <span>{`${totals.missingCost} sin costo cargado`}</span></>}</>}</span></div>
        <div className={`p-card p-kpi p-reveal ${totals.dead.length?'p-tone-r':''}`}><small>{profit?'Plata parada':'Stock parado'}</small><b className="p-mono">{profit?money(totals.deadValue):`${count(totals.dead.reduce((sum,row)=>sum+(row.plan.stock||0),0))} u.`}</b><span className="p-sub">{totals.dead.length?`${totals.dead.length} ${totals.dead.length===1?'producto':'productos'} sin ventas en ${PACE_DAYS} días${totals.deadShare>0?` · ${Math.round(totals.deadShare*100)} % de tu stock`:""}`:`Todo lo que tenés se vendió en los últimos ${PACE_DAYS} días`}</span></div>
        <div className={`p-card p-kpi p-reveal ${totals.extra.length?'p-tone-a':''}`}><small>Stock de más</small><b className="p-mono">{profit?money(totals.extraValue):`${count(totals.extra.reduce((sum,row)=>sum+row.plan.extraUnits,0))} u.`}</b><span className="p-sub">{totals.extra.length?`${totals.extra.length} ${totals.extra.length===1?'producto':'productos'} con stock para más de 6 meses`:'Ningún producto con stock para más de 6 meses'}</span></div>
        <div className="p-card p-kpi p-reveal p-hero"><small>Próximo pedido</small><b className="p-iv-next">{next?nextWhen??'Hoy':totals.lasts?'No hace falta':'—'}</b><span className="p-sub">{next?`${next.product_name} · ${count(next.plan.orderQty)} u.`:totals.lasts?`${totals.lasts.product_name} te alcanza para ${durText(totals.lasts.plan.days!)}`:'Ningún producto con stock se vendió en 30 días'}</span></div>
      </div>
      {paceError&&!recent&&<p className="p-sub p-warnLine" role="alert">No pudimos traer las ventas de los últimos {PACE_DAYS} días: el ritmo usa el período elegido arriba.</p>}
      <StockOver items={over} onPacks={()=>setTab('packs')}/>
      {toReview+questions>0&&<div className="p-note p-op-review"><span>{toReview>0?'Puede haber productos contados dos veces en este valor: packs o publicaciones que salen del mismo stock.':questions===1?'1 producto parece un combo. Si se arma con otros productos, hoy está contado dos veces.':`${questions} productos parecen combos. Si se arman con otros productos, hoy están contados dos veces.`}</span><button type="button" className="p-btn p-small" onClick={()=>setTab('packs')}>Revisar</button></div>}

      <div className="p-card p-reveal p-pd-main p-iv-main">
        <div className="p-cardHead"><div><span className="p-eyebrowS">TUS PRODUCTOS</span><h3>Qué hacer con cada uno</h3><p className="p-sub">Tocá un producto para ver a qué ritmo se vende y qué te conviene.</p></div>{profit&&<button type="button" className="p-btn p-small" onClick={()=>void download()}><Download className="p-i" aria-hidden="true"/>Descargar Excel</button>}</div>
        <div className="p-toolbar p-pd-tools p-iv-tools">
          <label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar producto o SKU" aria-label="Buscar producto o SKU"/></label>
          <div className="p-tabs">{FILTERS.map(([id,label])=><button type="button" key={id} className={filter===id?'p-on':''} aria-pressed={filter===id} onClick={()=>setFilter(id)}><span>{label}</span> <b>{items.filter(item=>inFilter(item,id)).length}</b></button>)}</div>
        </div>
        <StockTable items={shown} sort={sort} ascending={ascending} onSort={onSort} money={value=>money(value)} now={now} detail={item=>{const id=item.row.variant_id;return <StockDetail item={item} settings={settings} lead={plan.leads[String(id)]} leadDays={leadOf(plan,id)} supplier={supplierOf.get(id)} mates={matesOf(id).length} best={best} adsStopped={adsStopped} now={now} money={value=>money(value)} canEdit={canManage&&loaded} payment={payButton(item.row)} onLead={(days,everyone)=>saveLead(id,days,everyone)} onPacks={()=>setTab('packs')}/>;}}/>
      </div>
      {profit&&history&&<StockHistory view={past} money={value=>money(value)}/>}
      </>}
    </>}
  </>;
}
