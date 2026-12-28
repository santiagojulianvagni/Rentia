'use client';

import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, Download, Info, Lightbulb, Search } from 'lucide-react';
import RpClamp from './rp-clamp';
import { DEFAULT_PLAN, INVENTORY_LABELS, OVERSTOCK_DAYS, PACE_DAYS, dayFromToday, importLeadDays, inventoryPlan, inventoryTotals, orderNow, type ImportLead, type InventoryStatus, type PlanSettings, type PlannedRow, type StockLink } from '../../lib/inventory-plan';
import { mergeLinkedStock, packSuggestions, type LinkedProduct } from '../../lib/stock-packs';
import StockPacks from './stock-packs';
import StockOrderBuilder from './stock-order';
import StockDepots from './stock-depots';
import type { StockLocation } from '../../lib/stock-places';
import { incomingByProduct, incomingUnits, type Incoming, type ProductSupplier, type StockOrder } from '../../lib/stock-orders';
import { stockOrderPayment, type PlannedPayment } from '../../lib/planned-payments';
import type { ImportRecord } from '../../lib/imports';
import { AccessContext, EmptyData, downloadCsv, useMoney, type ProductAnalyticsRow } from '../../app/panel/shared';
import '../../app/panel/area-operacion.css';

// Inventario: cuánta plata tenés en stock, cuánta está parada, qué sobra y cuándo y cuánto pedir.
// El ritmo de venta se calcula siempre con los últimos 30 días (se piden aparte), así el estado no
// cambia de un día para el otro si elegís "7 días" arriba.
type Linked=ProductAnalyticsRow&{linkedStock:LinkedProduct[];fullUnits:number};
type Row=PlannedRow<Linked>;
const STATUS_CHIP:Record<InventoryStatus,string>={pedir:'p-r',pronto:'p-a',saludable:'p-g',sobrestock:'p-a',sin_movimiento:'p-r',sin_stock:'p-r',no_controla:'p-n'};
const STATUS_COLOR:Record<InventoryStatus,string>={pedir:'#ff6678',pronto:'#f5c451',saludable:'#32d583',sobrestock:'#f5c451',sin_movimiento:'#ff6678',sin_stock:'#ff6678',no_controla:'#16283a'};
const BAR_DAYS=240;
const PLAN_KEY='rentia-inventory-plan';
const IMPORT_LEAD_KEY='rentia-inventory-import-lead';
const num=(value:number)=>Math.round(value).toLocaleString('es-AR');
const rateText=(value:number)=>value.toFixed(2).replace('.',',');
const durText=(days:number)=>days<365?`${Math.round(days)} días`:`${(days/365).toFixed(1).replace('.',',')} años`;
const dayText=(date:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`)).replace('.','');
function Hint({children}:{children:ReactNode}) { return <span className="p-op-hint" tabIndex={0}><Info aria-hidden="true"/><span role="tooltip">{children}</span></span>; }
const getJson=<T,>(url:string)=>fetch(url,{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<T>:null).catch(()=>null);
const send=(url:string,method:string,body:unknown)=>fetch(url,{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(response=>response.ok?response.json():Promise.reject(new Error(String(response.status))));

export function InventorySection({rows,periodDays,syncing,onSync,onLinksChange,onIncomingChange,initialFilter}:{initialFilter?:string;rows:ProductAnalyticsRow[];period:string;periodDays?:number;syncing:boolean;onSync:()=>void;onLinksChange?:(links:StockLink[])=>void;onIncomingChange?:(incoming:Incoming[])=>void}) {
  const money=useMoney();
  const [paceRows,setPaceRows]=useState<ProductAnalyticsRow[]|null>(null);
  const [paceError,setPaceError]=useState(false);
  const [tab,setTab]=useState<'stock'|'pedido'|'depositos'|'packs'>('stock');
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState<'todos'|'pedir'|'sobre'|'sinmov'>(initialFilter==='sinmov'||initialFilter==='pedir'?initialFilter:'todos');
  const [settings,setSettings]=useState<PlanSettings>(DEFAULT_PLAN);
  const [pick,setPick]=useState<number|null>(null);
  const [now,setNow]=useState(0);
  const canManage=useContext(AccessContext);
  const [imports,setImports]=useState<ImportRecord[]>([]);
  const [links,setLinks]=useState<StockLink[]>([]);
  const [payments,setPayments]=useState<PlannedPayment[]>([]);
  // Armar pedido: proveedor y caja de cada producto, y pedidos en camino.
  const [locations,setLocations]=useState<StockLocation[]>([]);
  const [suppliers,setSuppliers]=useState<ProductSupplier[]>([]);
  const [orders,setOrders]=useState<StockOrder[]>([]);
  // Tiempo de llegada sacado de Importaciones (si el producto tiene una importación con fechas).
  const [useImportLead,setUseImportLead]=useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const [failed,setFailed]=useState<string|null>(null);
  useEffect(()=>{
    let cancelled=false;
    try{if(window.localStorage.getItem(IMPORT_LEAD_KEY)==='0')queueMicrotask(()=>{if(!cancelled)setUseImportLead(false);});}catch{/* sin guardado */}
    getJson<{imports?:ImportRecord[]}>('/api/imports').then(body=>{if(!cancelled&&body?.imports)setImports(body.imports);});
    getJson<{links?:StockLink[]}>('/api/products/stock-links').then(body=>{if(!cancelled&&body?.links)setLinks(body.links);});
    getJson<{orders?:StockOrder[];suppliers?:ProductSupplier[]}>('/api/products/orders').then(body=>{if(cancelled)return;if(body?.orders)setOrders(body.orders);if(body?.suppliers)setSuppliers(body.suppliers);});
    getJson<{payments?:PlannedPayment[]}>('/api/cashflow/planned').then(body=>{if(!cancelled&&body?.payments)setPayments(body.payments);});
    return ()=>{cancelled=true;};
  },[]);
  const toggleImportLead=(value:boolean)=>{setUseImportLead(value);try{window.localStorage.setItem(IMPORT_LEAD_KEY,value?'1':'0');}catch{/* sin guardado */}};
  // Se vuelve a pedir solo cuando cambian los datos (no en cada render del panel).
  const refresh=`${rows.length}:${rows.reduce((sum,row)=>sum+Number(row.stock||0)+row.units_sold,0)}`;
  useEffect(()=>{
    let cancelled=false;
    try{const raw=window.localStorage.getItem(PLAN_KEY);if(raw){const saved=JSON.parse(raw) as Partial<PlanSettings>;queueMicrotask(()=>{if(!cancelled)setSettings(current=>({...current,...saved}));});}}catch{/* sin guardado */}
    queueMicrotask(()=>{if(!cancelled)setNow(Date.now());});
    // Ritmo con los últimos 30 días, sea cual sea el período elegido arriba.
    fetch(`/api/products/analytics?days=${PACE_DAYS}`,{cache:'no-store'}).then(response=>response.ok?response.json():Promise.reject(new Error('pace'))).then((data:{products?:ProductAnalyticsRow[];stockLocations?:StockLocation[]})=>{if(cancelled)return;setPaceRows((data.products||[]).filter(row=>!row.rentia_archived));setLocations(data.stockLocations||[]);}).catch(()=>{if(!cancelled)setPaceError(true);});
    return ()=>{cancelled=true;};
  },[refresh]);
  const save=(next:PlanSettings)=>{setSettings(next);try{window.localStorage.setItem(PLAN_KEY,JSON.stringify(next));}catch{/* sin guardado */}};

  const source=paceRows||(paceError?rows:null);
  // Si no se pudieron traer los 30 días, el ritmo sale del período elegido: se divide por sus días.
  const paceDays=paceRows?PACE_DAYS:periodDays&&periodDays>0?periodDays:PACE_DAYS;
  // Lo que tardó la última importación de cada producto (de Importaciones).
  const leads=useMemo(()=>{const map=new Map<number,ImportLead>();if(imports.length)for(const row of source||[]){const lead=importLeadDays(imports,row.variant_id);if(lead)map.set(row.variant_id,lead);}return map;},[imports,source]);
  const leadFor=(variantId:number)=>useImportLead?leads.get(variantId)?.days??settings.leadDays:settings.leadDays;
  // Packs, combos y publicaciones que salen del stock de otro producto: un solo stock, ventas sumadas.
  const merged=useMemo<Linked[]>(()=>mergeLinkedStock(source||[],links),[source,links]);
  const toReview=useMemo(()=>packSuggestions(source||[],links).length,[source,links]);
  const today=dayFromToday(0,now);
  // Lo que ya está pedido y en camino (pedidos e importaciones): cuenta para no volver a pedirlo.
  const onTheWay=useMemo(()=>incomingByProduct(source||[],links,incomingUnits(orders,imports,today)),[source,links,orders,imports,today]);
  const boxes=useMemo(()=>new Map(suppliers.map(item=>[item.variantId,item.boxSize])),[suppliers]);
  const planned=useMemo<Row[]>(()=>merged.map(row=>({...row,plan:inventoryPlan({stock:row.stock,unitsSold:row.units_sold,unitCost:row.effective_cost,incoming:onTheWay.get(row.variant_id),boxSize:boxes.get(row.variant_id)},{...settings,leadDays:useImportLead?leads.get(row.variant_id)?.days??settings.leadDays:settings.leadDays},paceDays)})),[merged,settings,paceDays,leads,useImportLead,onTheWay,boxes]);
  const lateOrders=orders.filter(order=>!order.receivedAt&&order.expectedAt&&order.expectedAt<today).length;
  const orderDate=(row:Row)=>dayFromToday(Math.max(0,row.plan.daysToOrder??0),now);
  const paymentFor=(variantId:number)=>payments.find(item=>item.variantId===variantId)||null;
  // Un toque: anota el pago del pedido (unidades × costo) en el Cashflow para el día en que se pide.
  async function annotate(row:Row) {
    const payment=stockOrderPayment({productName:row.product_name,variantId:row.variant_id,units:row.plan.orderQty,unitCost:row.plan.cost,date:orderDate(row),dailyUnits:row.plan.rate});
    if(!payment)return;
    setBusy(`pago:${row.variant_id}`);setFailed(null);
    try{const body=await send('/api/cashflow/planned','POST',payment) as {payment:PlannedPayment};setPayments(list=>[...list,body.payment]);}
    catch{setFailed(`pago:${row.variant_id}`);}
    finally{setBusy(null);}
  }
  async function unannotate(payment:PlannedPayment) {
    setBusy(`pago:${payment.variantId}`);setFailed(null);
    try{await send('/api/cashflow/planned','DELETE',{id:payment.id});setPayments(list=>list.filter(item=>item.id!==payment.id));}
    catch{setFailed(`pago:${payment.variantId}`);}
    finally{setBusy(null);}
  }
  // Botón o estado de "Anotar el pago en el Cashflow" para un producto.
  function payButton(row:Row,full=false) {
    const existing=paymentFor(row.variant_id),key=`pago:${row.variant_id}`;
    if(existing)return <span className="p-op-paid">Anotado en el Cashflow: {money(existing.amount)} {existing.date<=today?'para hoy':`el ${dayText(existing.date)}`}{canManage&&<> · <button type="button" className="p-linkBtn" disabled={busy===key} onClick={()=>unannotate(existing)}>Quitar</button></>}</span>;
    if(!canManage||!row.plan.cost||!row.plan.orderQty)return null;
    return <span className="p-op-payWrap"><button type="button" className={full?'p-btn p-small p-primary':'p-linkBtn p-op-pay'} disabled={busy===key} onClick={()=>annotate(row)}>{full?`Anotar el pago en el Cashflow · ${money(row.plan.orderValue)} ${row.plan.daysToOrder!==null&&row.plan.daysToOrder<=0?'hoy':`el ${dayText(orderDate(row))}`}`:'Anotar el pago en el Cashflow'}</button>{failed===key&&<small className="p-op-payError" role="alert">No se pudo anotar. Probá de nuevo.</small>}</span>;
  }
  const totals=inventoryTotals(planned);
  const selling=planned.filter(row=>row.plan.rate>0&&row.plan.stock!==null).sort((a,b)=>b.plan.rate-a.plan.rate);
  const selected=selling.find(row=>row.variant_id===pick)||totals.next&&selling.find(row=>row.variant_id===totals.next!.variant_id)||selling[0]||null;
  const order=(row:Row)=>row.plan.daysToOrder!==null&&row.plan.daysToOrder<=0?'hoy':dayText(dayFromToday(row.plan.daysToOrder||0,now));
  const matches=(row:Row)=>filter==='todos'||(filter==='pedir'&&(row.plan.status==='pronto'||orderNow(row.plan)))||(filter==='sobre'&&row.plan.status==='sobrestock')||(filter==='sinmov'&&row.plan.status==='sin_movimiento');
  const rank:Record<InventoryStatus,number>={sin_stock:0,pedir:0,pronto:1,saludable:2,sobrestock:3,sin_movimiento:4,no_controla:5};
  const shown=planned.filter(row=>matches(row)&&`${row.product_name} ${row.sku||''}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>rank[a.plan.status]-rank[b.plan.status]||(a.plan.status==='sin_movimiento'?b.plan.value-a.plan.value:(a.plan.daysToOrder??Infinity)-(b.plan.daysToOrder??Infinity))||a.product_name.localeCompare(b.product_name,'es'));
  const best=selling[0]||null;
  const exportRows=()=>downloadCsv('rentia-inventario.csv',['Producto','SKU','Stock','Vendidas en 30 días','Vende por día','Te alcanza para (días)','Costo unitario','Plata en stock','Estado','Pedí (unidades)','Cuándo'],say=>shown.map(row=>[row.product_name,row.sku||'',row.stock??say('No controla'),row.units_sold,row.plan.rate.toFixed(2),row.plan.days===null?'':row.plan.days.toFixed(0),row.plan.cost,Math.round(row.plan.value),say(INVENTORY_LABELS[row.plan.status]),row.plan.orderQty||'',row.plan.rate>0&&row.plan.status!=='sobrestock'?say(order(row)):'']));

  function action(row:Row) {
    const plan=row.plan;
    if(plan.status==='no_controla')return 'Activá el control de stock en tu tienda';
    if(plan.status==='sin_movimiento')return 'Promocioná o armá un combo';
    if(plan.status==='sobrestock')return `Te sobran ${num(plan.extraUnits)} u.${plan.cost?` (${money(plan.extraValue)})`:''}. No compres más`;
    if(plan.rate<=0)return 'Sin ventas en 30 días: no hace falta pedir';
    if(plan.daysToOrder!==null&&plan.daysToOrder<=0)return `Pedí ${num(plan.orderQty)} u. hoy`;
    if(plan.status==='pronto')return `Pedí ${num(plan.orderQty)} u. antes del ${order(row)}`;
    return `Pedí ${num(plan.orderQty)} u. el ${order(row)}`;
  }

  const selectedLead=selected?leadFor(selected.variant_id):settings.leadDays;
  const importLead=selected?leads.get(selected.variant_id)||null:null;
  const span=selected?Math.max(1,selected.plan.daysToOrder??0)+selectedLead+settings.coverDays:1;
  const posOrder=selected?Math.max(0,selected.plan.daysToOrder??0)/span*100:0;
  const posArrive=selected?(Math.max(0,selected.plan.daysToOrder??0)+selectedLead)/span*100:0;

  return <>
    <div className="p-head"><div><div className="p-eyebrow">DATOS REALES</div><h1>Inventario</h1><p>Cuánta plata tenés en stock, qué está parado, qué sobra y cuándo te conviene pedir. El ritmo de venta se calcula con los últimos {PACE_DAYS} días.</p></div></div>
    {!rows.length&&!planned.length?<EmptyData syncing={syncing} onSync={onSync}/>
    :!source?<div className="p-empty">Calculando el ritmo de los últimos {PACE_DAYS} días…</div>
    :<>
      <div className="p-tabs p-op-invTabs" role="group" aria-label="Partes de Inventario">{([['stock','Tu stock'],['pedido','Armar pedido'],['depositos','Depósitos'],['packs','Combos y packs']] as const).map(([id,label])=><button type="button" key={id} className={tab===id?'p-on':''} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}{(id==='packs'?toReview:id==='pedido'?lateOrders:0)>0&&<span className="p-op-tabCount">{id==='packs'?toReview:lateOrders}</span>}</button>)}</div>
      {tab==='packs'?<StockPacks rows={source} links={links} canManage={canManage} onLinks={next=>{setLinks(next);onLinksChange?.(next);}}/>
      :tab==='depositos'?<StockDepots rows={source} links={links} locations={locations} paceDays={paceDays}/>
      :tab==='pedido'?<StockOrderBuilder rows={planned} suppliers={suppliers} orders={orders} canManage={canManage} settings={settings} onSettings={save} leadFor={leadFor} now={now} onSuppliers={setSuppliers} onOrders={(next,paid)=>{setOrders(next);if(paid)setPayments(paid);onIncomingChange?.(incomingUnits(next,imports,today));}}/>:<>
      {toReview>0&&<div className="p-note p-op-review"><span>Puede haber productos contados dos veces en este valor: packs o publicaciones que salen del mismo stock.</span><button type="button" className="p-btn p-small" onClick={()=>setTab('packs')}>Revisar</button></div>}
      <div className="p-grid p-g4" style={{marginBottom:16}}>
        <div className="p-card p-kpi p-reveal"><small>Valor de tu stock <Hint>Unidades en stock × costo de cada producto.{totals.missingCost?` Hay ${totals.missingCost} ${totals.missingCost===1?'producto':'productos'} con stock y sin costo cargado: no suman.`:''}{toReview?' Puede haber stock contado dos veces: mirá «Combos y packs».':''}</Hint></small><b className="p-mono">{money(totals.value)}</b><span className="p-sub">Al costo · {num(totals.units)} unidades{totals.missingCost?` · ${totals.missingCost} sin costo`:''}</span></div>
        <div className={`p-card p-kpi p-reveal ${totals.deadValue?'p-tone-r':''}`}><small>Plata parada</small><b className="p-mono">{money(totals.deadValue)}</b><span className="p-sub">{totals.dead.length?`${totals.dead.length} ${totals.dead.length===1?'producto':'productos'} sin ventas en ${PACE_DAYS} días · ${Math.round(totals.deadShare*100)} % de tu stock`:`Todo lo que tenés se vendió en los últimos ${PACE_DAYS} días`}</span></div>
        <div className={`p-card p-kpi p-reveal ${totals.extraValue?'p-tone-a':''}`}><small>Stock de más</small><b className="p-mono">{money(totals.extraValue)}</b><span className="p-sub">{totals.extra.length?`${totals.extra.length} ${totals.extra.length===1?'producto':'productos'} con stock para más de 6 meses`:'Ningún producto con stock para más de 6 meses'}</span></div>
        <div className="p-card p-kpi p-reveal p-hero"><small>Próximo pedido</small><b className="p-mono" style={{fontSize:22}}>{totals.next?(totals.next.plan.daysToOrder!<=0?'Hoy':dayText(dayFromToday(totals.next.plan.daysToOrder!,now))):'—'}</b><span className="p-sub">{totals.next?`${totals.next.product_name} · ${num(totals.next.plan.orderQty)} u.`:'Ningún producto se vendió en 30 días'}</span></div>
      </div>
      {paceError&&<p className="p-sub p-warnLine" role="alert">No pudimos traer las ventas de los últimos {PACE_DAYS} días: el ritmo usa el período elegido arriba.</p>}

      <div className="p-toolbar">
        <label className="p-search"><Search className="p-i" aria-hidden="true"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Buscar producto o SKU" aria-label="Buscar producto o SKU"/></label>
        <div className="p-tabs">{([['todos','Todos'],['pedir','Para pedir'],['sobre','Stock de más'],['sinmov','Sin movimiento']] as const).map(([id,label])=><button type="button" key={id} className={filter===id?'p-on':''} onClick={()=>setFilter(id)}>{label}</button>)}</div>
        <button type="button" className="p-btn" style={{marginLeft:'auto'}} onClick={exportRows}><Download className="p-i" aria-hidden="true"/>Exportar CSV</button>
      </div>
      <div className="p-tableWrap p-reveal p-op-invTable"><table>
        <thead><tr><th>Producto</th><th className="p-r">Stock</th><th className="p-r">Vende por día</th><th>Te alcanza para</th><th className="p-r">Plata en stock</th><th>Estado</th><th>Qué hacer</th></tr></thead>
        <tbody>{shown.map(row=>{
          const plan=row.plan,width=plan.days===null?0:Math.min(100,plan.days/BAR_DAYS*100);
          return <tr key={row.variant_id}>
            <td style={{maxWidth:280}}><RpClamp text={row.product_name}/><br/><small className="p-sub">{row.sku||'Sin SKU'}</small>{row.linkedStock.length>0&&<small className="p-op-linked">{row.linkedStock.length===1?'Suma las ventas de 1 pack o publicación.':`Suma las ventas de ${row.linkedStock.length} packs o publicaciones.`}{row.linkedStock.some(item=>!item.auto)&&<> <button type="button" className="p-linkBtn" onClick={()=>setTab('packs')}>Ver cuáles</button></>}</small>}</td>
            <td className="p-r p-mono">{plan.stock===null?'—':num(plan.stock)}{plan.stock!==null&&row.fullUnits>0&&<small className="p-op-inFull">{`${num(row.fullUnits)} en Full`}</small>}{plan.incoming>0&&<small className="p-op-way">{`+ ${num(plan.incoming)} en camino`}</small>}</td>
            <td className="p-r p-mono">{plan.rate===0?'0':rateText(plan.rate)}</td>
            <td>{plan.status==='no_controla'?<span className="p-op-small">La tienda no lleva el stock</span>:plan.status==='sin_stock'?<span className="p-op-small">Sin stock</span>:plan.days===null?<span className="p-op-small">No se vendió en {PACE_DAYS} días</span>:
              <div className="p-op-dur" title="Las rayitas marcan 1 mes y 6 meses">
                <span className="p-op-durBar"><i style={{width:`${width}%`,background:STATUS_COLOR[plan.status]}}/><u style={{left:`${30/BAR_DAYS*100}%`}}/><u style={{left:`${OVERSTOCK_DAYS/BAR_DAYS*100}%`}}/></span>
                <span className="p-op-durText">{durText(plan.days)}</span>
              </div>}</td>
            <td className={`p-r p-mono p-op-money ${plan.status==='sin_movimiento'&&plan.value>0?'p-neg':''}`}>{plan.stock===null?'—':plan.cost?money(plan.value):<span className="p-chip p-a">Sin costo</span>}</td>
            <td><span className={`p-chip ${STATUS_CHIP[plan.status]}`}>{INVENTORY_LABELS[plan.status]}</span></td>
            <td className="p-op-small" style={{color:'#c8d6e2'}}>{action(row)}{orderNow(plan)&&payButton(row)}</td>
          </tr>;
        })}{!shown.length&&<tr><td colSpan={7} className="p-empty">No hay productos para este filtro.</td></tr>}</tbody>
      </table></div>

      <div className="p-op-invGrid">
        <div className="p-card p-reveal">
          <span className="p-eyebrowS">PLATA PARADA</span>
          <h3 style={{margin:'4px 0 4px'}}>{money(totals.deadValue)} en productos que no se vendieron en {PACE_DAYS} días</h3>
          <p className="p-op-small" style={{margin:'0 0 14px'}}>Ordenados por cuánta plata tenés metida en cada uno.</p>
          {totals.dead.length?totals.dead.slice(0,8).map(row=><div className="p-op-deadRow" key={row.variant_id}>
            <span>{row.product_name}</span><b className="p-mono">{row.plan.cost?money(row.plan.value):'Sin costo'}</b>
            <div className="p-op-track"><i style={{width:`${totals.dead[0].plan.value?Math.max(2,row.plan.value/totals.dead[0].plan.value*100):0}%`,background:'#ff6678'}}/></div>
            <small>{num(row.plan.stock||0)} u. × {row.plan.cost?money(row.plan.cost):'sin costo cargado'}</small>
          </div>):<p className="p-op-small">No tenés productos parados: todo lo que tiene stock se vendió en los últimos {PACE_DAYS} días.</p>}
          {totals.dead.length>8&&<p className="p-op-small">Y {totals.dead.length-8} más en la tabla (filtro «Sin movimiento»).</p>}
          {totals.dead.length>0&&<div className="p-op-ideas">
            {best&&<div className="p-op-idea"><Lightbulb aria-hidden="true"/><span>Armá combos con «{best.product_name}», que es lo que más se vende ({rateText(best.plan.rate)} por día). Ejemplo: «{best.product_name}» + «{totals.dead[0].product_name}».</span></div>}
            <div className="p-op-idea"><Lightbulb aria-hidden="true"/><span>Liquidá con descuento lo que más plata tiene parada: aunque ganes poco, recuperás plata que hoy no trabaja.</span></div>
            {totals.missingCost>0&&<div className="p-op-idea"><AlertTriangle aria-hidden="true" style={{color:'var(--amber)'}}/><span>Hay {totals.missingCost} {totals.missingCost===1?'producto':'productos'} con stock y sin costo cargado: su plata no se cuenta. Cargalo en Costos de productos.</span></div>}
          </div>}
        </div>

        <div className="p-card p-reveal">
          <span className="p-eyebrowS">PEDIDO SUGERIDO</span>
          <h3 style={{margin:'4px 0 12px'}}>Cuánto pedir y cuándo</h3>
          {!selected?<p className="p-op-small">Ningún producto con stock se vendió en los últimos {PACE_DAYS} días: no hay pedido para sugerir.</p>:<>
            <div className="p-op-inputs">
              <label>Producto
                <select value={selected.variant_id} onChange={event=>setPick(Number(event.target.value))}>{selling.map(row=><option key={row.variant_id} value={row.variant_id}>{row.product_name}{row.sku?` · ${row.sku}`:''}</option>)}</select>
              </label>
              <label>Tarda en llegarte (días){importLead&&useImportLead?<input type="number" value={importLead.days} readOnly aria-describedby="p-op-leadNote"/>:<input type="number" min={1} max={365} value={settings.leadDays} onChange={event=>save({...settings,leadDays:Math.max(1,Math.min(365,Number(event.target.value)||1))})}/>}</label>
              <label>Querés stock para (días)<input type="number" min={7} max={365} value={settings.coverDays} onChange={event=>save({...settings,coverDays:Math.max(7,Math.min(365,Number(event.target.value)||7))})}/></label>
            </div>
            <label className="p-op-small p-op-safety">Colchón por si se atrasa:
              <select value={settings.safetyDays} onChange={event=>save({...settings,safetyDays:Number(event.target.value)})}>
                <option value={0}>sin colchón</option><option value={7}>1 semana</option><option value={14}>2 semanas</option><option value={30}>1 mes</option>
              </select>
              {!importLead&&<span>· Si importás, el tiempo puede salir de Importaciones.</span>}
            </label>
            {importLead&&<p className="p-op-leadNote" id="p-op-leadNote">{useImportLead?<>Sale de Importaciones: «{importLead.name}» tardó {importLead.days} {importLead.days===1?'día':'días'}, del primer pago ({dayText(importLead.from)}) a la {importLead.received?'llegada':'llegada estimada'} ({dayText(importLead.to)}). <button type="button" className="p-linkBtn" onClick={()=>{setPick(selected.variant_id);toggleImportLead(false);}}>Poner otro tiempo</button></>:<>Tu importación «{importLead.name}» tardó {importLead.days} {importLead.days===1?'día':'días'}. <button type="button" className="p-linkBtn" onClick={()=>{setPick(selected.variant_id);toggleImportLead(true);}}>Usar ese tiempo</button></>}</p>}
            {selected.plan.status==='sobrestock'?<div className="p-note p-op-warnNote">Con este ritmo, este producto te alcanza para {durText(selected.plan.days||0)}. No hace falta pedir: te sobran {num(selected.plan.extraUnits)} unidades.</div>:<>
              <div className="p-op-answer">
                <div><small>Cuándo pedir</small><b>{(selected.plan.daysToOrder??0)<=0?'Hoy':dayText(dayFromToday(selected.plan.daysToOrder??0,now))}</b><span>{(selected.plan.daysToOrder??0)<=0?'Ya estás tarde: pedí cuanto antes':`Dentro de ${Math.floor(selected.plan.daysToOrder??0)} días, cuando te queden unas ${num(selected.plan.reorderPoint)} u.`}</span></div>
                <div><small>Cuánto pedir</small><b>{num(selected.plan.orderQty)} unidades</b><span>{rateText(selected.plan.rate)} por día × {settings.coverDays} días{(selected.plan.daysToOrder??0)<=0?' + lo que te falta para llegar':''}{selected.plan.cost?` · ${money(selected.plan.orderValue)} al costo`:''}</span></div>
              </div>
              <div className="p-op-timeline" aria-hidden="true">
                {/* Si el pedido cae hoy o muy cerca, va en la misma marca que "Hoy" (si no, los textos se pisan). */}
                <span className="p-op-tl" style={{left:'0%',transform:'none',justifyItems:'start'}}><i style={{background:posOrder<=0?'var(--amber)':'var(--cyan)'}}/>Hoy · {num(selected.plan.stock||0)} u.{posOrder<=0?' · pedís':posOrder<22?` · pedís el ${order(selected)}`:''}</span>
                {posOrder>0&&<span className="p-op-tl" style={{left:`${posOrder}%`}}><i style={{background:'var(--amber)'}}/>{posOrder>=22?'Pedís':''}</span>}
                <span className="p-op-tl" style={{left:`${posArrive}%`}}><i style={{background:'var(--green)'}}/>Llega</span>
                <span className="p-op-tl" style={{left:'100%',transform:'translateX(-100%)',justifyItems:'end'}}><i style={{background:'#2c4863'}}/>Stock hasta acá</span>
              </div>
            </>}
            {selected.plan.status!=='sobrestock'&&<div className="p-op-payRow">{payButton(selected,true)}{!paymentFor(selected.variant_id)&&canManage&&selected.plan.cost>0&&<span className="p-op-small">Con un toque se anota el pago del pedido en el Cashflow para esa fecha.</span>}{!selected.plan.cost&&<span className="p-op-small">Cargá el costo del producto para anotar el pago en el Cashflow.</span>}</div>}
            <p className="p-op-why">Cómo se calcula: el ritmo es lo que vendiste en los últimos {PACE_DAYS} días dividido {PACE_DAYS}. Conviene pedir cuando el stock alcance justo para lo que tarda en llegarte más el colchón. Se pide lo que vendés en los días que querés cubrir.</p>
          </>}
        </div>
      </div>
      </>}
    </>}
  </>;
}
