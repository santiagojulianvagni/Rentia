'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, Info, Mail, MessageCircle, Phone, Undo2 } from 'lucide-react';
import { cartAgeGroup, DEFAULT_RECOVERY_TEMPLATE, fillRecoveryTemplate, recoveryLabel, shortName, whatsappLink, type cartSummary, type CartContact } from '../../lib/abandoned-carts';
import RpChart from './rp-chart';
import { compactMoney, fillDays, groupDays, unitForDays, type ChartPeriod, type ChartUnit } from '../../lib/chart-series';
import '../../app/panel/area-operacion.css';

type RecentCart=ReturnType<typeof cartSummary>['recent'][number]&{contact:CartContact|null};
type BoughtCart=ReturnType<typeof cartSummary>['bought'][number]&{contact:CartContact|null};
type Summary=Omit<ReturnType<typeof cartSummary>,'recent'|'bought'>&{recent:RecentCart[];bought:BoughtCart[];previousRate:number|null;syncedAt:string|null;canSeeContacts:boolean;storeName:string;period?:ChartPeriod};
type Via='whatsapp'|'email'|'telefono'|'otro';
type DayRow={date:string;carts:number;value:number;recoveredCarts:number;recovered:number};
const VIA_LABELS:Record<Via,string>={whatsapp:'WhatsApp',email:'email',telefono:'teléfono',otro:'otro medio'};
const dayLabel=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'2-digit',month:'short',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
// Detalle del día en el gráfico: "jueves, 10 de diciembre" (igual que el Resumen semanal).
const longDayLabel=(value:string)=>new Intl.DateTimeFormat('es-AR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
const shortDay=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(value));
const monthLabel=(value:string,long:boolean)=>new Intl.DateTimeFormat('es-AR',long?{month:'long',year:'numeric',timeZone:'UTC'}:{month:'short',timeZone:'UTC'}).format(new Date(`${value}T12:00:00Z`));
const CART_UNIT:Record<ChartUnit,{that:string;That:string}>={'día':{that:'ese día',That:'Ese día'},semana:{that:'esa semana',That:'Esa semana'},mes:{that:'ese mes',That:'Ese mes'}};
// Gráfico por día con todos los días del período (los días sin carritos, en cero); con más de un
// mes, por semana o por mes para que las barras no queden finitas. Al lado de lo que quedó sin
// comprar va lo que se compró después.
function cartChart(daily:DayRow[],period:ChartPeriod|undefined) {
  const days=fillDays(daily,period,date=>({date,carts:0,value:0,recoveredCarts:0,recovered:0}));
  const unit=period?unitForDays(days.length):'día';
  const rows=groupDays(days,unit,(total,row)=>({...total,carts:total.carts+row.carts,value:total.value+row.value,recoveredCarts:total.recoveredCarts+row.recoveredCarts,recovered:total.recovered+row.recovered}));
  return {unit,rows:rows.map(row=>({...row,label:unit==='mes'?monthLabel(row.date,false):dayLabel(row.date),detail:unit==='mes'?monthLabel(row.date,true):unit==='semana'?`Semana del ${dayLabel(row.date)}`:longDayLabel(row.date),key:row.date}))};
}
function ago(value:string) {
  const minutes=Math.max(0,Math.round((Date.now()-Date.parse(value))/60000));
  if(minutes<60)return minutes<=1?'recién':`hace ${minutes} min`;
  const hours=Math.round(minutes/60);
  if(hours<24)return `hace ${hours} h`;
  const days=Math.round(hours/24);
  return `hace ${days} ${days===1?'día':'días'}`;
}
const pct=(value:number)=>`${Math.round(value*100)} %`;
function Hint({children}:{children:ReactNode}) { return <span className="p-op-hint" tabIndex={0}><Info aria-hidden="true"/><span role="tooltip">{children}</span></span>; }

// Mensaje y cupón: quedan guardados en este navegador.
const TEMPLATE_KEY='rentia-cart-template';
type Coupon={on:boolean;code:string;percent:number};
function useSaved<T>(key:string,initial:T) {
  const [value,setValue]=useState<T>(initial);
  useEffect(()=>{try{const raw=window.localStorage.getItem(key);if(raw)queueMicrotask(()=>setValue(JSON.parse(raw) as T));}catch{/* sin guardado */}},[key]);
  const save=(next:T)=>{setValue(next);try{window.localStorage.setItem(key,JSON.stringify(next));}catch{/* sin guardado */}};
  return [value,save] as const;
}

// Carritos abandonados: cuánta plata quedó en la mesa, cuáles se compraron después, qué productos
// se abandonan y a quién escribirle. Al tocar WhatsApp o email el carrito queda marcado como
// contactado para todo el equipo, así nadie le escribe dos veces al mismo comprador.
export default function AbandonedCarts({query,period,money,tiendanubeConnected,onConnect}:{query:string;period:string;money:(value:number)=>string;tiendanubeConnected:boolean;onConnect:()=>void}) {
  const [data,setData]=useState<Summary|null>(null);
  const [error,setError]=useState(false);
  const [tab,setTab]=useState<'pending'|'contacted'|'bought'>('pending');
  const [notice,setNotice]=useState('');
  const [template,setTemplate]=useSaved(TEMPLATE_KEY,DEFAULT_RECOVERY_TEMPLATE);
  const [coupon,setCoupon]=useSaved<Coupon>(`${TEMPLATE_KEY}-coupon`,{on:false,code:'',percent:10});
  const [now,setNow]=useState(0);
  useEffect(()=>{
    let cancelled=false;
    void Promise.resolve().then(()=>{if(!cancelled){setData(null);setError(false);setNow(Date.now());}});
    fetch(`/api/insights/carts?${query}`,{cache:'no-store'}).then(async response=>{
      if(!response.ok)throw new Error();
      const result=await response.json() as Summary;
      if(!cancelled)setData(result);
    }).catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;};
  },[query]);

  // La marca se ve al instante; si el servidor no la guarda, se vuelve atrás y se avisa.
  async function mark(cart:RecentCart,via:Via|null) {
    const previous=data;
    setNotice('');
    setData(current=>current&&{...current,recent:current.recent.map(item=>item.externalId===cart.externalId?{...item,contactedAt:via?new Date().toISOString():null,contactedBy:via?'Vos':null,contactedVia:via}:item)});
    const response=await fetch('/api/insights/carts/contacted',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({externalId:cart.externalId,via})}).catch(()=>null);
    if(!response?.ok){setData(previous);setNotice('No pudimos guardar la marca de contactado. Intentá de nuevo.');}
  }

  const pending=data?.recent.filter(cart=>!cart.contactedAt)||[];
  const contacted=data?.recent.filter(cart=>cart.contactedAt)||[];
  const groups={hoy:[] as RecentCart[],semana:[] as RecentCart[],viejos:[] as RecentCart[]};
  for(const cart of pending)groups[cartAgeGroup(cart.createdAt,now||Date.parse(cart.createdAt))].push(cart);
  // De hoy, los más nuevos primero; de la semana y los viejos, primero los de más plata.
  groups.hoy.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));groups.semana.sort((a,b)=>b.total-a.total);groups.viejos.sort((a,b)=>b.total-a.total);
  const productOf=(cart:RecentCart)=>cart.items.length?`${cart.items[0].name}${cart.items.length>1?` y ${cart.items.length-1} más`:''}`:null;
  const messageFor=(cart:RecentCart)=>fillRecoveryTemplate(template,{name:cart.contact?.name||null,product:productOf(cart),link:cart.contact?.recoveryUrl||null,store:data?.storeName||'nuestra tienda',coupon:coupon.on&&cartAgeGroup(cart.createdAt,now)==='viejos'?{code:coupon.code,percent:coupon.percent}:null});
  const sample=groups.hoy[0]||groups.semana[0]||groups.viejos[0]||null;
  const sampleOld=groups.viejos[0]||null;
  const preview=sample?messageFor(coupon.on&&sampleOld?sampleOld:sample):fillRecoveryTemplate(template,{name:'Ana',product:'tu producto',link:'https://tu-tienda.com/carrito',store:data?.storeName||'nuestra tienda',coupon:coupon.on?{code:coupon.code,percent:coupon.percent}:null});
  const previewName=sample?shortName((coupon.on&&sampleOld?sampleOld:sample).contact?.name||null)?.split(' ')[0]||'tu cliente':'Ana';
  const topMax=Math.max(1,...(data?.topProducts||[]).map(product=>product.value));
  const todayCount=groups.hoy.length;
  const rateDelta=data&&data.previousRate!==null&&data.count?data.rate-data.previousRate:null;

  function renderRow(cart:RecentCart,kind:'hoy'|'semana'|'viejos'|'contacted') {
    const message=messageFor(cart);
    const whatsapp=whatsappLink(cart.contact?.phone||null,message);
    const who=shortName(cart.contact?.name||null);
    return <div key={cart.externalId} className={`p-op-cartRow ${kind==='hoy'?'is-hot':kind==='viejos'?'is-old':''}`}>
      <div className="p-op-cartWho">
        <b>{who||productOf(cart)||'Carrito'} <span className="p-mono" style={{fontWeight:600,marginLeft:6}}>{money(cart.total)}</span></b>
        <small>{who?`${productOf(cart)||'Productos'} · `:''}{cart.units} {cart.units===1?'unidad':'unidades'} · {shortDay(cart.createdAt)}</small>
        {!cart.contact&&cart.externalId.startsWith('sh')&&<small>Shopify no comparte el contacto del comprador.</small>}
      </div>
      {kind==='contacted'?<span className="p-op-age">Le escribieron {ago(cart.contactedAt!)}{cart.contactedBy?` · ${cart.contactedBy} vía ${VIA_LABELS[(cart.contactedVia||'otro') as Via]}`:''}</span>:<span className="p-op-age">{ago(cart.createdAt)}</span>}
      {kind==='contacted'?<div className="p-op-cartAct"><span className="p-chip p-n">Todavía no compró</span>{data?.canSeeContacts&&<button type="button" className="p-op-iconBtn" title="Desmarcar como contactado" aria-label="Desmarcar como contactado" onClick={()=>void mark(cart,null)}><Undo2 aria-hidden="true"/></button>}</div>
      :data?.canSeeContacts?<div className="p-op-cartAct">
        {whatsapp&&<a className="p-op-iconBtn" href={whatsapp} target="_blank" rel="noopener noreferrer" title="Escribir por WhatsApp" aria-label="Escribir por WhatsApp" onClick={()=>void mark(cart,'whatsapp')}><MessageCircle aria-hidden="true"/></a>}
        {cart.contact?.email&&<a className="p-op-iconBtn" href={`mailto:${cart.contact.email}?subject=${encodeURIComponent(`Tu carrito en ${data.storeName}`)}&body=${encodeURIComponent(message)}`} title="Escribir por email" aria-label="Escribir por email" onClick={()=>void mark(cart,'email')}><Mail aria-hidden="true"/></a>}
        <button type="button" className="p-op-iconBtn" title="Ya lo contacté" aria-label="Ya lo contacté" onClick={()=>void mark(cart,cart.contact?.phone?'telefono':'otro')}><Phone aria-hidden="true"/></button>
      </div>:<span/>}
    </div>;
  }

  return <>
    <div className="p-head"><div><div className="p-eyebrow">VENTAS QUE NO SE CERRARON · {period}</div><h1>Carritos abandonados</h1><p>Compras que llegaron hasta el checkout, con los datos de contacto cargados, y no se pagaron. Tu tienda los guarda 30 días; Rentia te arma el historial completo.</p></div></div>
    {!tiendanubeConnected?<div className="p-card p-soon"><div><h2>Conectá tu tienda</h2><p className="p-sub">Los carritos abandonados vienen de tu tienda en Tiendanube o Shopify.</p><button type="button" className="p-btn p-primary" onClick={onConnect}>Ir a integraciones</button></div></div>
    :error?<div className="p-notice p-warning" role="alert"><div><b>No pudimos cargar los carritos</b><p>Recargá la página para intentar de nuevo.</p></div></div>
    :!data?<div className="p-empty">Buscando carritos…</div>
    :!data.syncedAt?<div className="p-empty">Estamos trayendo tus carritos de los últimos 30 días. Aparecen después de la próxima actualización de tu tienda.</div>
    :<>
      <div className="p-grid p-g4" style={{marginBottom:16}}>
        <div className="p-card p-kpi p-reveal p-tone-r"><small>Plata en carritos sin comprar</small><b className="p-mono">{money(data.value)}</b><span className="p-sub">{data.count.toLocaleString('es-AR')} {data.count===1?'carrito':'carritos'}{data.recovered?` · ya no cuenta ${data.recovered===1?'el que compró':`los ${data.recovered} que compraron`}`:''}</span></div>
        <div className="p-card p-kpi p-reveal" style={{'--i':1} as CSSProperties}><small>Tasa de abandono <Hint>De cada 100 compras que llegaron al pago, cuántas no se pagaron. Ya descuenta a los que volvieron y compraron.</Hint></small><b className="p-mono">{data.count?pct(data.rate):'—'}</b><span className="p-sub">{data.previousRate!==null&&rateDelta!==null?<>Período anterior: {pct(data.previousRate)} · {Math.abs(rateDelta)<0.005?'igual':rateDelta<0?<span style={{color:'var(--green)'}}>mejoró</span>:<span style={{color:'var(--coral)'}}>empeoró</span>}</>:'De cada 100 compras que llegaron al checkout'}</span></div>
        <div className="p-card p-kpi p-reveal" style={{'--i':2} as CSSProperties}><small>Falta contactar</small><b className="p-mono">{data.pendingContact.toLocaleString('es-AR')}</b><span className="p-sub">{todayCount?<><span style={{color:'var(--cyan)'}}>{todayCount} de hoy</span> · </>:null}{data.contacted?`${data.contacted} ya ${data.contacted===1?'contactado':'contactados'}`:'Ninguno contactado todavía'}</span></div>
        <div className={`p-card p-kpi p-reveal ${data.recovered?'p-hero':''}`} style={{'--i':3} as CSSProperties}><small>Ventas recuperadas</small><b className="p-mono">{money(data.recoveredValue)}</b>
          <div className="p-op-kpiSplit"><span className={`p-chip ${data.recoveredAlone?'p-g':'p-n'}`}>{data.recoveredAlone} {data.recoveredAlone===1?'compró solo':'compraron solos'}</span><span className={`p-chip ${data.recoveredAfterContact?'p-g':'p-n'}`}>{data.recoveredAfterContact} después de tu mensaje</span></div></div>
      </div>
      {(data.count>0||data.recovered>0)&&(()=>{const chart=cartChart(data.daily,data.period),words=CART_UNIT[chart.unit];return <div className="p-card p-reveal" style={{marginBottom:16}}><div className="p-cardHead"><div><span className="p-eyebrowS">POR {chart.unit.toUpperCase()}</span><h3>Plata en carritos, {chart.unit==='día'?'todos los días':chart.unit==='semana'?'todas las semanas':'todos los meses'} del período</h3></div></div>
        <RpChart data={chart.rows} valueKey="value" secondKey={data.recovered?'recovered':null} secondColor="#32d583" secondName="Compraron después" secondTotal={money(data.recoveredValue)} type="bar" color="#ff6678" height={200} format={value=>money(value)} axisFormat={value=>compactMoney(value,money)} name="Sin comprar" legend total={`${money(data.value)} · ${data.count.toLocaleString('es-AR')} ${data.count===1?'carrito':'carritos'}`}
          average={chart.unit==='día'&&data.period?{label:'Promedio por día',format:value=>compactMoney(value,money)}:undefined}
          tipNote={point=>{const carts=Number(point.carts)||0,bought=Number(point.recoveredCarts)||0;if(!carts&&!bought)return `${words.That} no hubo carritos abandonados.`;return `${carts.toLocaleString('es-AR')} sin comprar${bought?` y ${bought} que ${bought===1?'compró':'compraron'} después`:''} ${words.that}`;}}/>
      </div>;})()}
      <div className="p-op-cartGrid">
        <div className="p-card p-reveal">
          <div className="p-cardHead" style={{marginBottom:8}}>
            <div><span className="p-eyebrowS">RECUPERÁ LAS VENTAS</span><h3>A quién escribirle</h3><span className="p-sub">{data.canSeeContacts?'Al tocar WhatsApp o email el carrito queda marcado como contactado para todo el equipo. Conviene escribir en las primeras 24 horas.':'Los datos de contacto los ven el propietario y los administradores.'}</span></div>
          </div>
          <div className="p-tabs" role="tablist" aria-label="Carritos" style={{marginBottom:8,width:'fit-content'}}>
            <button type="button" role="tab" aria-selected={tab==='pending'} className={tab==='pending'?'p-on':undefined} onClick={()=>setTab('pending')}>Para contactar ({pending.length})</button>
            <button type="button" role="tab" aria-selected={tab==='contacted'} className={tab==='contacted'?'p-on':undefined} onClick={()=>setTab('contacted')}>Contactados ({contacted.length})</button>
            <button type="button" role="tab" aria-selected={tab==='bought'} className={tab==='bought'?'p-on':undefined} onClick={()=>setTab('bought')}>Compraron después ({data.recovered})</button>
          </div>
          {notice&&<p className="p-sub p-warnLine" role="alert">{notice}</p>}
          {tab==='pending'&&(pending.length?<>
            {groups.hoy.length>0&&<><div className="p-op-group" style={{color:'var(--cyan)'}}>De hoy · escribiles ya</div>{groups.hoy.map(cart=>renderRow(cart,'hoy'))}</>}
            {groups.semana.length>0&&<><div className="p-op-group">Esta semana · primero los de más plata</div>{groups.semana.map(cart=>renderRow(cart,'semana'))}</>}
            {groups.viejos.length>0&&<><div className="p-op-group">Más viejos · menos chance, probá con cupón</div>{groups.viejos.map(cart=>renderRow(cart,'viejos'))}</>}
          </>:<div className="p-empty">No queda nadie por contactar en este período.</div>)}
          {tab==='contacted'&&(contacted.length?<>
            <p className="p-op-small" style={{margin:'4px 0 10px'}}>Si alguno compra, pasa solo a «Compraron después» y cuenta como recuperado por tu mensaje.</p>
            {contacted.map(cart=>renderRow(cart,'contacted'))}
          </>:<div className="p-empty">Todavía no contactaste a nadie en este período.</div>)}
          {tab==='bought'&&<>
            {data.bought.length?data.bought.map(cart=>{const who=shortName(cart.contact?.name||null);return <div key={cart.externalId} className="p-op-cartRow is-bought">
              <div className="p-op-cartWho"><b>{who||cart.items[0]?.name||'Carrito'} <span className="p-mono" style={{fontWeight:600,marginLeft:6}}>{money(cart.total)}</span></b><small>{who&&cart.items[0]?`${cart.items[0].name} · `:''}{cart.units} {cart.units===1?'unidad':'unidades'} · {shortDay(cart.createdAt)}</small></div>
              <span className="p-chip p-g"><Check style={{width:12,height:12}} aria-hidden="true"/>{recoveryLabel(cart.createdAt,cart.recovery)}</span>
              <span className="p-op-small">{cart.contactedAt&&cart.recovery.paidAt>=cart.contactedAt?'Compró después de tu mensaje':'No le escribas'}</span>
            </div>;}):<div className="p-empty">Ningún carrito de este período terminó en compra todavía.</div>}
            <div className="p-op-how">Cómo lo sabe Rentia: busca si la misma persona (mismo email o teléfono) pagó una orden en los 7 días siguientes. Si no hay contacto, mira mismo producto y mismo monto.</div>
          </>}
        </div>
        <div style={{display:'grid',gap:16,alignContent:'start'}}>
          <div className="p-card p-op-msg p-reveal">
            <div><span className="p-eyebrowS">MENSAJE QUE SE MANDA</span><h3>Lo podés cambiar</h3></div>
            <textarea value={template} onChange={event=>setTemplate(event.target.value)} aria-label="Texto del mensaje" maxLength={600}/>
            <span className="p-op-small">Podés usar {'{nombre}'}, {'{producto}'}, {'{link}'} y {'{tienda}'}. {template!==DEFAULT_RECOVERY_TEMPLATE&&<button type="button" className="p-linkBtn" onClick={()=>setTemplate(DEFAULT_RECOVERY_TEMPLATE)}>Volver al original</button>}</span>
            <label className="p-op-switch"><input type="checkbox" checked={coupon.on} onChange={event=>setCoupon({...coupon,on:event.target.checked})}/><i/>Sumar un cupón (solo para carritos de más de 7 días)</label>
            {coupon.on&&<div className="p-op-couponRow">
              <label>Código<input value={coupon.code} onChange={event=>setCoupon({...coupon,code:event.target.value.slice(0,40)})} placeholder="VUELVE10"/></label>
              <label>Descuento (%)<input type="number" min={1} max={90} value={coupon.percent} onChange={event=>setCoupon({...coupon,percent:Math.max(1,Math.min(90,Number(event.target.value)||0))})}/></label>
              <span className="p-op-small">El cupón tiene que existir en tu tienda: Rentia no lo crea.</span>
            </div>}
            <div className="p-op-small">Así le llega a {previewName}:</div>
            <div className="p-op-bubble">{preview}</div>
          </div>
          <div className="p-card p-reveal">
            <span className="p-eyebrowS">QUÉ SE ABANDONA</span><h3 style={{marginBottom:10}}>Productos en más carritos</h3>
            {data.topProducts.length?data.topProducts.map(product=><div className="p-op-deadRow" key={product.name}>
              <span>{product.name}</span><b className="p-mono">{money(product.value)}</b>
              <div className="p-op-track"><i style={{width:`${Math.max(1.5,product.value/topMax*100)}%`,background:'#ff6678'}}/></div>
              <small>{product.carts} {product.carts===1?'carrito':'carritos'} · {product.units} {product.units===1?'unidad':'unidades'}</small>
            </div>):<div className="p-empty">No hay carritos abandonados en este período.</div>}
            {data.topProducts[0]&&data.topProducts[0].carts>=3&&<p className="p-op-why">Si un producto aparece mucho, revisá su precio, su envío o sus fotos.</p>}
          </div>
        </div>
      </div>
      <p className="p-sub" style={{marginTop:14}}>El contacto del comprador se guarda cifrado, lo ven solo el propietario y los administradores, y se borra a los 90 días. El resumen del carrito (fecha, importe y productos) queda en tu historial.</p>
    </>}
  </>;
}
