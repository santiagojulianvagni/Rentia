'use client';

import { Fragment, useMemo, useRef, useState } from 'react';
import { Copy, Download, PackageCheck, Wallet } from 'lucide-react';
import RpDate from './rp-date';
import RpSelect from './rp-select';
import Stepper from './stepper';
import { parseAmount } from './cash-accounts';
import { dayFromToday, orderNow, type PlanSettings, type PlannedRow } from '../../lib/inventory-plan';
import type { PlannedPayment } from '../../lib/planned-payments';
import { MAX_BOX, MAX_ORDER_UNITS, fitBudget, orderMessage, orderTotal, toBoxes, type ProductSupplier, type StockOrder } from '../../lib/stock-orders';
import { downloadCsv, useMoney, useSeesProfit } from '../../app/panel/shared';

// Inventario · Armar pedido: lo que hay que comprar, agrupado por proveedor, ajustado a la plata que hay.
// "Ya lo pedí" lo deja en camino (no se vuelve a sugerir) hasta que se marca que llegó. Las cuentas están
// en lib/stock-orders y lib/inventory-plan.
type Row=PlannedRow<{variant_id:number;provider:string;sku:string|null;product_name:string;stock:number|null;units_sold:number;effective_cost:number}>;
type Props={rows:Row[];suppliers:ProductSupplier[];orders:StockOrder[];canManage:boolean;settings:PlanSettings;settingsError:boolean;onSettings:(next:PlanSettings)=>void;leadFor:(variantId:number)=>number;now:number;onSuppliers:(items:ProductSupplier[])=>void;onOrders:(orders:StockOrder[],payments?:PlannedPayment[])=>void};
const num=(value:number)=>Math.round(value).toLocaleString('es-AR');
const rateText=(value:number)=>value.toFixed(value<1?2:1).replace('.',',');
const dayText=(date:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`));
const FAIL='No se pudo guardar. Probá de nuevo.';
const NONE='';
type Edit={variantId:number;supplier:string;box:number;lead:number|null;all:boolean;everyone:boolean};

export default function StockOrderBuilder({rows,suppliers,orders,canManage,settings,settingsError,onSettings,leadFor,now,onSuppliers,onOrders}:Props) {
  const money=useMoney();
  const [picked,setPicked]=useState<Record<number,boolean>>({});
  const [typed,setTyped]=useState<Record<number,number>>({});
  const [added,setAdded]=useState<number[]>([]);
  // Tope de plata: lo que quedó afuera se guarda para poder volver a sumarlo con un tope más alto.
  const [budgetOpen,setBudgetOpen]=useState(false);
  const [budgetText,setBudgetText]=useState('');
  const [budget,setBudget]=useState<number|null>(null);
  const [cut,setCut]=useState<number[]>([]);
  const [edit,setEdit]=useState<Edit|null>(null);
  const [confirming,setConfirming]=useState(false);
  const [arrivals,setArrivals]=useState<Record<string,string>>({});
  const [pay,setPay]=useState(true);
  const [payOn,setPayOn]=useState('');
  const [busy,setBusy]=useState<string|null>(null);
  const [notice,setNotice]=useState<{key:string;text:string;bad?:boolean}|null>(null);
  const onWay=useRef<HTMLDivElement>(null);
  const today=dayFromToday(0,now);

  const supplierOf=useMemo(()=>new Map(suppliers.map(item=>[item.variantId,item])),[suppliers]);
  const names=useMemo(()=>[...new Set(suppliers.map(item=>item.supplier).filter((name):name is string=>Boolean(name)))].sort((a,b)=>a.localeCompare(b,'es')),[suppliers]);
  const listed=rows.filter(row=>row.plan.stock!==null&&row.plan.rate>0&&(orderNow(row.plan)||row.plan.status==='pronto')||added.includes(row.variant_id)).sort((a,b)=>(a.plan.daysToOrder??Infinity)-(b.plan.daysToOrder??Infinity)||a.product_name.localeCompare(b.product_name,'es'));
  const isOn=(row:Row)=>picked[row.variant_id]??(orderNow(row.plan)||added.includes(row.variant_id));
  const unitsOf=(row:Row)=>typed[row.variant_id]??Math.max(row.plan.box,row.plan.orderQty);
  const chosen=listed.filter(isOn);
  // La lista viene ordenada por urgencia: primero va el proveedor de lo más urgente.
  const groupsOf=(list:Row[])=>{const map=new Map<string,Row[]>();for(const row of list){const key=supplierOf.get(row.variant_id)?.supplier||NONE;map.set(key,[...(map.get(key)||[]),row]);}return [...map];};
  const groups=groupsOf(listed),buying=groupsOf(chosen);
  const profit=useSeesProfit();
  const totalOf=(list:Row[])=>list.reduce((sum,row)=>sum+unitsOf(row)*row.plan.cost,0);
  const total=totalOf(chosen),units=chosen.reduce((sum,row)=>sum+unitsOf(row),0),noCost=chosen.filter(row=>!row.plan.cost).length;
  // Con esto, el que menos dura te alcanza para…
  const lasts=chosen.filter(row=>row.plan.rate>0).map(row=>((row.plan.stock||0)+row.plan.incoming+unitsOf(row))/row.plan.rate);
  const soonest=rows.filter(row=>row.plan.stock!==null&&row.plan.rate>0&&row.plan.daysToOrder!==null&&!orderNow(row.plan)).sort((a,b)=>a.plan.daysToOrder!-b.plan.daysToOrder!)[0]||null;
  const pending=orders.filter(order=>!order.receivedAt),received=orders.filter(order=>order.receivedAt).slice(0,3);
  const late=(order:StockOrder)=>Boolean(order.expectedAt&&order.expectedAt<today);

  async function call<T>(key:string,url:string,method:string,body:unknown):Promise<T|null> {
    setBusy(key);setNotice(null);
    try{
      const response=await fetch(url,{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      if(response.ok)return await response.json() as T;
      const error=(await response.json().catch(()=>null) as {error?:string}|null)?.error;
      setNotice({key,bad:true,text:error==='too_many_payments'?'Tenés demasiados pagos anotados en el Cashflow. Borrá los viejos o guardá el pedido sin anotar el pago.':error==='too_many_orders'?'Tenés demasiados pedidos en camino. Marcá los que ya llegaron.':FAIL});
    }catch{setNotice({key,bad:true,text:FAIL});}
    finally{setBusy(null);}
    return null;
  }
  const say=(key:string)=>notice?.key===key&&<p className={notice.bad?'p-op-payError':'p-op-orderOk'} role={notice.bad?'alert':'status'}>{notice.text}</p>;

  function reset() {setPicked({});setTyped({});setAdded([]);setBudget(null);setBudgetText('');setBudgetOpen(false);setCut([]);setConfirming(false);setArrivals({});}
  function applyBudget() {
    const amount=parseAmount(budgetText);
    if(amount===null||!(amount>0)){setNotice({key:'tope',bad:true,text:'Escribí cuánta plata tenés, en pesos.'});return;}
    const pool=listed.filter(row=>isOn(row)||cut.includes(row.variant_id));
    const fitted=fitBudget(pool.map(row=>({id:row.variant_id,cost:row.plan.cost,rate:row.plan.rate,stock:(row.plan.stock||0)+row.plan.incoming,units:Math.max(row.plan.box,row.plan.orderQty,typed[row.variant_id]||0),box:row.plan.box})),amount);
    const nextTyped={...typed},nextPicked={...picked},nextCut:number[]=[];
    for(const row of pool){
      if(!row.plan.cost)continue;
      const fit=fitted.get(row.variant_id)||0;
      nextPicked[row.variant_id]=fit>0;
      if(fit>0)nextTyped[row.variant_id]=fit;else {nextCut.push(row.variant_id);delete nextTyped[row.variant_id];}
    }
    setTyped(nextTyped);setPicked(nextPicked);setCut(nextCut);setBudget(amount);setNotice(null);
  }
  async function saveSupplier() {
    if(!edit)return;
    const supplier=edit.supplier.trim()||null;
    const others=edit.all&&supplier?listed.filter(row=>row.variant_id!==edit.variantId&&!supplierOf.get(row.variant_id)?.supplier):[];
    // El tiempo de llegada puede ir a todo lo que se le compra al mismo proveedor.
    const mates=edit.everyone&&supplier?suppliers.filter(item=>item.variantId!==edit.variantId&&item.supplier===supplier):[];
    const data=await call<{suppliers:ProductSupplier[]}>('proveedor','/api/products/suppliers','PUT',{items:[{variantId:edit.variantId,supplier,boxSize:edit.box,leadDays:edit.lead},...others.map(row=>{const own=supplierOf.get(row.variant_id);return {variantId:row.variant_id,supplier,boxSize:own?.boxSize||1,leadDays:edit.everyone?edit.lead:own?.leadDays??null};}),...mates.map(item=>({...item,leadDays:edit.lead}))]});
    if(!data)return;
    // Con otra caja, la cantidad se vuelve a redondear.
    setTyped(current=>current[edit.variantId]===undefined?current:{...current,[edit.variantId]:toBoxes(current[edit.variantId],edit.box)});
    onSuppliers(data.suppliers);setEdit(null);
  }
  async function copy(key:string,list:Row[]) {
    const text=orderMessage(list.map(row=>({name:row.product_name,sku:row.sku,units:unitsOf(row),box:row.plan.box})));
    try{await navigator.clipboard.writeText(text);setNotice({key:`copiar:${key}`,text:'Copiado. Pegalo en el chat de tu proveedor.'});}
    catch{setNotice({key:`copiar:${key}`,bad:true,text:'Tu navegador no dejó copiar. Usá «Descargar planilla».'});}
  }
  const download=()=>downloadCsv('rentia-pedido.csv',['Proveedor','Producto','SKU','Unidades','Viene en cajas de',...(profit?['Costo unitario','Total']:[])],say=>buying.flatMap(([name,list])=>list.map(row=>[name||say('Sin proveedor'),row.product_name,row.sku||'',unitsOf(row),row.plan.box,...(profit?[row.plan.cost||'',row.plan.cost?unitsOf(row)*row.plan.cost:'']:[])])));
  const arrivalOf=(name:string,list:Row[])=>arrivals[name]??dayFromToday(Math.max(...list.map(row=>leadFor(row.variant_id))),now);
  async function ordered() {
    const data=await call<{orders:StockOrder[];paid:number;payments?:PlannedPayment[]}>('pedir','/api/products/orders','POST',{payOn:pay&&total>0?payOn||today:null,orders:buying.map(([name,list])=>({supplier:name||null,expectedAt:arrivalOf(name,list)||null,lines:list.map(row=>({variantId:row.variant_id,name:row.product_name,units:unitsOf(row),unitCost:row.plan.cost,dailyUnits:Math.round(row.plan.rate*10000)/10000}))}))});
    if(!data)return;
    const wanted=pay&&total>0;
    reset();onOrders(data.orders,data.payments);
    setNotice({key:'camino',text:wanted&&!data.paid?'Listo, quedó en camino. El pago no se anotó: para eso hace falta permiso en Finanzas.':wanted?'Listo, quedó en camino y el pago se anotó en el Cashflow.':'Listo, quedó en camino.'});
    window.setTimeout(()=>onWay.current?.scrollIntoView({block:'center'}),60);
  }
  async function mark(order:StockOrder,done:boolean) {
    const data=await call<{orders:StockOrder[]}>('camino','/api/products/orders','PATCH',{id:order.id,received:done});
    if(!data)return;
    onOrders(data.orders);
    if(done)setNotice({key:'camino',text:'Listo. Sumá esas unidades al stock de tu tienda: hasta que lo hagas, Rentia puede volver a sugerirlas.'});
  }
  async function remove(order:StockOrder) {
    const data=await call<{orders:StockOrder[];payments?:PlannedPayment[]}>('camino','/api/products/orders','DELETE',{id:order.id});
    if(!data)return;
    onOrders(data.orders,data.payments);
    setNotice({key:'camino',text:order.paymentId?'Pedido borrado, junto con su pago del Cashflow.':'Pedido borrado.'});
  }
  const setNumber=(key:'leadDays'|'coverDays',text:string,min:number)=>onSettings({...settings,[key]:Math.max(min,Math.min(365,Number(text)||min))});
  const addable=rows.filter(row=>!listed.includes(row)).sort((a,b)=>a.product_name.localeCompare(b.product_name,'es'));

  return <>
    <div className="p-card p-op-orderSet p-reveal">
      <label>Tarda en llegarte, en general (días)<input type="number" disabled={!canManage} min={1} max={365} value={settings.leadDays} onChange={event=>setNumber('leadDays',event.target.value,1)}/></label>
      <label>Querés stock para (días)<input type="number" disabled={!canManage} min={7} max={365} value={settings.coverDays} onChange={event=>setNumber('coverDays',event.target.value,7)}/></label>
      <label>Colchón por si se atrasa<select disabled={!canManage} value={settings.safetyDays} onChange={event=>onSettings({...settings,safetyDays:Number(event.target.value)})}><option value={0}>sin colchón</option><option value={7}>1 semana</option><option value={14}>2 semanas</option><option value={30}>1 mes</option></select></label>
      {addable.length>0&&<label>Agregar un producto<span className="p-input"><RpSelect value="" onChange={event=>{const id=Number(event.target.value);if(id){setAdded(current=>[...current,id]);setPicked(current=>({...current,[id]:true}));}}} aria-label="Agregar un producto"><option value="" disabled>Elegí el producto</option>{addable.map(row=><option key={row.variant_id} value={String(row.variant_id)}>{`${row.product_name}${row.sku?` · ${row.sku}`:''}${row.provider==='mercadolibre'?' · Mercado Libre':''}`}</option>)}</RpSelect></span></label>}
    </div>

    {settingsError&&<p className="p-sub p-warnLine" role="alert">No se pudieron guardar estos días. Probá de nuevo.</p>}

    {!listed.length?<div className="p-card p-op-orderEmpty p-reveal"><PackageCheck aria-hidden="true"/><div><h3>Hoy no hace falta pedir nada</h3><p className="p-sub">{soonest?<><span>{`Lo próximo es «${soonest.product_name}»: conviene pedirlo el ${dayText(dayFromToday(soonest.plan.daysToOrder!,now))}.`}</span> <span>Si querés pedir antes, agregalo arriba.</span></>:'Todavía no hay ventas de productos con stock para calcular un pedido. Si querés armar uno igual, agregá los productos arriba.'}</p></div></div>
    :<div className={`p-op-order ${profit?'':'is-lite'}`}>
      <div className="p-op-orderList">{groups.map(([name,list])=>{const mine=list.filter(isOn);return <div className="p-card p-op-orderGroup p-reveal" key={name||'sin-proveedor'}>
        <div className="p-op-orderHead"><div><b>{name?<span translate="no">{name}</span>:'Sin proveedor'}</b>{!name&&<small>Poné a quién le comprás y Rentia te separa los pedidos.</small>}</div>
          <span className="p-mono">{profit?money(totalOf(mine)):null}</span>
          <button type="button" className="p-btn p-small" disabled={!mine.length} onClick={()=>void copy(name,mine)}><Copy className="p-i" aria-hidden="true"/>Copiar para WhatsApp</button></div>
        {say(`copiar:${name}`)}
        <div className="p-op-orderRow p-op-orderTitles" aria-hidden="true"><span/><span>Producto</span><span>Tenés</span><span>En camino</span><span>Te dura</span><span>Pedir</span><span>{profit?'Total':null}</span></div>
        {list.map(row=>{const on=isOn(row),plan=row.plan,urgent=orderNow(plan),current=supplierOf.get(row.variant_id);return <Fragment key={row.variant_id}>
          <div className={`p-op-orderRow ${on?'':'is-off'}`}>
            <input type="checkbox" checked={on} onChange={()=>{setPicked(state=>({...state,[row.variant_id]:!on}));setCut(state=>state.filter(id=>id!==row.variant_id));}} aria-label={`Pedir ${row.product_name}`}/>
            <div className="p-op-packName"><span>{row.product_name}</span><small><span>{plan.rate>0?`${rateText(plan.rate)} por día`:'Sin ventas en 30 días'}</span>{profit&&<> · <span>{plan.cost?`${money(plan.cost)} c/u`:'sin costo cargado'}</span></>}{plan.box>1&&<> · <span>{`cajas de ${num(plan.box)}`}</span></>}{!urgent&&plan.status==='pronto'&&<> · <span>{`conviene antes del ${dayText(dayFromToday(plan.daysToOrder!,now))}`}</span></>}{canManage&&<> <button type="button" className="p-linkBtn" onClick={()=>{setNotice(null);setEdit({variantId:row.variant_id,supplier:current?.supplier||'',box:current?.boxSize||1,lead:current?.leadDays??null,all:!current?.supplier,everyone:true});}}>{current?.supplier?'Cambiar proveedor':'Poner proveedor'}</button></>}</small></div>
            <div data-label="Tenés"><span className="p-mono">{plan.stock===null?'—':num(plan.stock)}</span></div>
            <div data-label="En camino"><span className="p-mono">{plan.incoming?num(plan.incoming):'—'}</span></div>
            <div data-label="Te dura">{plan.days===null?<span className="p-sub">—</span>:<span className={`p-chip ${urgent?'p-r':plan.status==='pronto'?'p-a':'p-g'}`}>{plan.days<1?'Sin stock':Math.round(plan.days)===1?'1 día':`${num(plan.days)} días`}</span>}</div>
            <div data-label="Pedir"><Stepper value={unitsOf(row)} step={plan.box} max={MAX_ORDER_UNITS} disabled={!on} onChange={value=>setTyped(state=>({...state,[row.variant_id]:value}))} label={`Unidades de ${row.product_name}`}/></div>
            {profit&&<div data-label="Total"><span className="p-mono">{plan.cost?money(unitsOf(row)*plan.cost):'—'}</span></div>}
          </div>
          {edit?.variantId===row.variant_id&&<div className="p-op-orderEdit">
            <label>Proveedor<span className="p-input"><input value={edit.supplier} maxLength={80} list="p-op-suppliers" autoFocus placeholder="Ej.: Laboratorio Norte" onChange={event=>setEdit({...edit,supplier:event.target.value})}/></span></label>
            <label>Viene en cajas de<Stepper value={edit.box} max={MAX_BOX} onChange={value=>setEdit(state=>state&&{...state,box:value})} label="Unidades por caja"/></label>
            <label>Tarda en llegarte (días)<span className="p-input"><input inputMode="numeric" value={edit.lead??''} placeholder={String(settings.leadDays)} onChange={event=>{const days=Number(event.target.value.replace(/\D/g,''));setEdit({...edit,lead:days>0?Math.min(365,days):null});}}/></span></label>
            {edit.supplier.trim()&&suppliers.some(item=>item.variantId!==edit.variantId&&item.supplier===edit.supplier.trim())&&<label className="p-op-orderAll"><input type="checkbox" checked={edit.everyone} onChange={event=>setEdit({...edit,everyone:event.target.checked})}/><span>Usar estos días en todo lo que le comprás</span></label>}
            {!current?.supplier&&list.length>1&&<label className="p-op-orderAll"><input type="checkbox" checked={edit.all} onChange={event=>setEdit({...edit,all:event.target.checked})}/><span>Usar este proveedor para todos los que no tienen</span></label>}
            <div className="p-op-dupActions"><button type="button" className="p-btn p-small p-primary" disabled={busy==='proveedor'} onClick={()=>void saveSupplier()}>Guardar</button><button type="button" className="p-btn p-small p-ghost" disabled={busy==='proveedor'} onClick={()=>setEdit(null)}>Cancelar</button></div>
            {say('proveedor')}
          </div>}
        </Fragment>;})}
      </div>;})}<datalist id="p-op-suppliers">{names.map(name=><option key={name} value={name}/>)}</datalist></div>

      <div className="p-card p-op-orderSide p-reveal">
        <span className="p-eyebrowS">TU PEDIDO</span>
        <h3 className="p-mono">{profit?money(total):units===1?'1 unidad':`${num(units)} unidades`}</h3>
        <dl><div><dt>Productos</dt><dd>{num(chosen.length)}</dd></div><div><dt>Unidades</dt><dd>{num(units)}</dd></div><div><dt>Proveedores</dt><dd>{num(buying.filter(([name])=>name).length)}</dd></div>{lasts.length>0&&<div><dt>Te alcanza, como mínimo, para</dt><dd>{`${num(Math.floor(Math.min(...lasts)))} días`}</dd></div>}</dl>
        {profit&&noCost>0&&<p className="p-sub p-warnLine">{noCost===1?'1 producto no tiene costo cargado: no suma en el total.':`${noCost} productos no tienen costo cargado: no suman en el total.`}</p>}
        {!profit?null:!budgetOpen?<><div className="p-note">¿No te alcanza la plata? Poné cuánto tenés y Rentia arma el pedido con lo más urgente.</div><button type="button" className="p-btn p-small" onClick={()=>setBudgetOpen(true)}><Wallet className="p-i" aria-hidden="true"/>Tengo un tope de plata</button></>
        :<form className="p-op-budget" onSubmit={event=>{event.preventDefault();applyBudget();}}>
          <label>¿Cuánta plata tenés? (en pesos)<span className="p-input"><span>$</span><input inputMode="decimal" value={budgetText} autoFocus onChange={event=>setBudgetText(event.target.value)} placeholder="500.000"/></span></label>
          <div className="p-op-dupActions"><button type="submit" className="p-btn p-small p-primary">Ajustar el pedido</button><button type="button" className="p-btn p-small p-ghost" onClick={()=>{reset();setAdded(added);}}>Volver a lo sugerido</button></div>
          {say('tope')}
          {budget!==null&&<div className="p-note"><span>{total>budget?`Te pasás ${money(total-budget)} del tope.`:`Entra en tu tope y te quedan ${money(budget-total)}.`}</span>{cut.length>0&&<> <span>{cut.length===1?'Quedó afuera 1 producto.':`Quedaron afuera ${cut.length} productos.`}</span></>}</div>}
        </form>}
        <button type="button" className="p-btn p-small" disabled={!chosen.length} onClick={download}><Download className="p-i" aria-hidden="true"/>Descargar planilla</button>
        {canManage&&(!confirming?<><button type="button" className="p-btn p-primary" disabled={!chosen.length} onClick={()=>{setNotice(null);setPayOn(today);setConfirming(true);}}><PackageCheck className="p-i" aria-hidden="true"/>Ya lo pedí</button><p className="p-sub">Queda «en camino» y no se vuelve a sugerir. Rentia no le manda nada a tu proveedor.</p></>
        :<div className="p-op-orderConfirm">
          <b>¿Cuándo llega?</b>
          {buying.map(([name,list])=><label key={name||'sin-proveedor'}><span>{name?<span translate="no">{name}</span>:'Sin proveedor'}</span><span className="p-input"><RpDate value={arrivalOf(name,list)} min={today} onChange={event=>setArrivals(state=>({...state,[name]:event.target.value}))} aria-label="Fecha de llegada" placeholder="No sé"/></span></label>)}
          {total>0&&<label className="p-op-orderAll"><input type="checkbox" checked={pay} onChange={event=>setPay(event.target.checked)}/><span>{`Anotar el pago en el Cashflow (${money(total)})`}</span></label>}
          {total>0&&pay&&<label><span>Lo pagás el</span><span className="p-input"><RpDate value={payOn||today} min={today} required onChange={event=>setPayOn(event.target.value)} aria-label="Fecha del pago"/></span></label>}
          <div className="p-op-dupActions"><button type="button" className="p-btn p-small p-primary" disabled={busy==='pedir'||!chosen.length} onClick={()=>void ordered()}>Guardar pedido</button><button type="button" className="p-btn p-small p-ghost" disabled={busy==='pedir'} onClick={()=>setConfirming(false)}>Cancelar</button></div>
          {say('pedir')}
        </div>)}
      </div>
    </div>}

    {(pending.length>0||received.length>0||notice?.key==='camino')&&<div className="p-card p-op-packGroup p-op-onWay p-reveal" ref={onWay}>
      <span className="p-eyebrowS">EN CAMINO</span>
      <h3>{!pending.length?'No hay pedidos en camino':pending.length===1?'1 pedido en camino':`${pending.length} pedidos en camino`}</h3>
      {say('camino')}
      {[...pending,...received].map(order=><div className={`p-op-wayRow ${order.receivedAt?'is-off':''}`} key={order.id}>
        <div className="p-op-packName"><span>{order.supplier?<span translate="no">{order.supplier}</span>:'Sin proveedor'}</span><small>{order.lines.slice(0,4).map(line=>`${num(line.units)} × ${line.name}`).join(' · ')}{order.lines.length>4&&<span>{` y ${order.lines.length-4} más`}</span>}</small></div>
        <span className={late(order)&&!order.receivedAt?'p-chip p-a':'p-sub'}>{order.receivedAt?`Llegó el ${dayText(order.receivedAt)}`:!order.expectedAt?`Pedido el ${dayText(order.orderedAt)}`:late(order)?`Tenía que llegar el ${dayText(order.expectedAt)}`:`Llega el ${dayText(order.expectedAt)}`}</span>
        <b className="p-mono">{!profit?null:orderTotal(order)>0?money(orderTotal(order)):'—'}</b>
        {canManage&&<div className="p-op-comboAct">{order.receivedAt?<button type="button" className="p-linkBtn" disabled={busy==='camino'} onClick={()=>void mark(order,false)}>Todavía no llegó</button>:<><button type="button" className="p-btn p-small" disabled={busy==='camino'} onClick={()=>void mark(order,true)}>Ya llegó</button><button type="button" className="p-linkBtn" disabled={busy==='camino'} onClick={()=>void remove(order)}>Borrar pedido</button></>}</div>}
      </div>)}
    </div>}
    <p className="p-op-why">Cómo se calcula: Rentia mira lo que vendiste en los últimos 30 días, lo que te queda y lo que ya viene en camino. Suma lo que vas a vender mientras llega el pedido, el colchón y los días que querés cubrir, y lo redondea a cajas enteras.</p>
  </>;
}
