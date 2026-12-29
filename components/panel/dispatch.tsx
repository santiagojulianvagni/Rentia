'use client';

import { useContext, useState } from 'react';
import { ArrowUpRight, Check, PackageCheck } from 'lucide-react';
import { AccessContext } from '../../app/panel/shared';
import { formatShipBy, type DispatchItem } from '../../lib/meli-dispatch';
import { DISPATCH_DAYS, DISPATCH_NAMES, daysLabel, type DispatchChannel, type ReviewRow } from '../../lib/store-dispatch';
import RpSelect from './rp-select';
import { channelOf, type DispatchData, type DispatchOps } from './dispatch-data';
import { MeliReputation } from './meli-reputation';
import '../../app/panel/area-operacion.css';
import '../../app/panel/area-despachos.css';

// Despachos: una tarjeta por canal, con su logo, y en cada venta hasta cuándo hay tiempo. Abajo, lo que hay que
// revisar y la reputación de Mercado Libre.
const LOGOS:Record<DispatchChannel,string>={tiendanube:'/brands/tiendanube-icon.png',shopify:'/brands/shopify.svg',mercadolibre:'/brands/mercado-libre-icon.png'};
const MAX_ROWS=6;
type Done={channel:DispatchChannel;orderId:string;name:string};
type OnDone=(done:Done)=>void;
const numberOf=(row:{number:string|null;orderId:string})=>`#${row.number||row.orderId}`;

export function DispatchSection({ops,onNavigate}:{ops:DispatchOps;onNavigate:(section:string)=>void}) {
  const {data,now}=ops,canManage=useContext(AccessContext);
  const [only,setOnly]=useState<DispatchChannel|null>(null),[last,setLast]=useState<Done|null>(null),[error,setError]=useState('');
  async function send(body:object) {
    setError('');
    const response=await fetch('/api/dispatch',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}).catch(()=>null);
    if(!response?.ok)setError('No pudimos guardar el cambio. Probá de nuevo.');
    ops.reload();
    return Boolean(response?.ok);
  }
  const settings=(change:Partial<DispatchData['settings']>)=>{if(data)ops.setData({...data,settings:{...data.settings,...change}});void send(change);};
  async function done(sale:Done) {
    if(data)ops.setData({...data,dispatch:data.dispatch.filter(item=>item.channel!==sale.channel||item.orderId!==sale.orderId),review:data.review.filter(item=>item.channel!==sale.channel||item.orderId!==sale.orderId)});
    if(await send({channel:sale.channel,orderId:sale.orderId,done:true}))setLast(sale);
  }
  const head=<div className="p-head"><div><div className="p-eyebrow">OPERACIÓN</div><h1>Despachos</h1><p>Lo que te falta mandar en cada canal y hasta cuándo tenés.</p></div></div>;
  if(!data||!now)return <>{head}<div className="p-card p-empty">Cargando…</div></>;
  if(!data.channels.length)return <>{head}<div className="p-card p-empty p-shipConnect"><p>Conectá tu tienda o Mercado Libre para ver qué te falta despachar.</p><button type="button" className="p-btn p-primary" onClick={()=>onNavigate('integraciones')}>Conectar un canal</button></div></>;
  // Primero el canal más urgente; los que no tienen nada quedan al final.
  const groups=data.channels.map(channel=>({channel,...ops.count(channel)})).sort((a,b)=>b.overdue-a.overdue||b.today-a.today||b.items.length-a.items.length);
  const shown=groups.filter(group=>!only||group.channel===only),review=data.review.filter(row=>!only||row.channel===only);
  const tallest=shown.reduce((best,group)=>group.items.length>best.items.length?group:best,shown[0]).channel;
  const stores=data.channels.filter(channel=>channel!=='mercadolibre'),total=groups.reduce((sum,group)=>sum+group.items.length,0);
  return <>
    {head}
    <div className="p-dp-bar">
      {data.channels.length>1&&<div className="p-dp-chips" role="group" aria-label="Ver un canal">
        <button type="button" className={only?'':'is-on'} aria-pressed={!only} onClick={()=>setOnly(null)}><span>Todos</span> <b>{total}</b></button>
        {data.channels.map(channel=><button type="button" key={channel} className={only===channel?'is-on':''} aria-pressed={only===channel} onClick={()=>setOnly(channel)}><img src={LOGOS[channel]} alt=""/><span>{DISPATCH_NAMES[channel]}</span> <b>{ops.count(channel).items.length}</b></button>)}
      </div>}
      <label className="p-op-switch"><input type="checkbox" checked={data.settings.mail} disabled={!canManage} onChange={event=>settings({mail:event.target.checked})}/><i/><span>Avisarme por mail lo que vence</span></label>
    </div>
    {error&&<p className="p-dp-msg is-bad" role="alert">{error}</p>}
    {last&&<p className="p-dp-msg" role="status"><Check className="p-i" aria-hidden="true"/><span>{`Listo, sacamos la venta ${last.name} de la lista.`}</span> <button type="button" className="p-linkBtn" onClick={()=>{setLast(null);void send({channel:last.channel,orderId:last.orderId,done:false});}}>Deshacer</button></p>}
    <div className={`p-dp-grid ${shown.length>1?'is-many':''} ${shown.length>2?'is-three':''}`}>
      {shown.map(group=><ChannelCard key={group.channel} {...group} now={now} canManage={canManage} unmarked={data.unmarked.includes(group.channel)} tall={group.channel===tallest} days={data.settings.days} shared={stores.length>1} onDays={days=>settings({days})} onDone={done}/>)}
    </div>
    <ReviewCard rows={review} noNews={data.noNews.filter(channel=>!only||channel===only)} canManage={canManage} onDone={done}/>
    {(!only||only==='mercadolibre')&&<MeliReputation data={data} now={now} canManage={canManage} onTips={tips=>settings({tips})}/>}
  </>;
}

type CardProps={channel:DispatchChannel;items:DispatchItem[];overdue:number;today:number;now:Date;canManage:boolean;unmarked:boolean;tall:boolean;days:number;shared:boolean;onDays:(days:number)=>void;onDone:OnDone};
function ChannelCard({channel,items,overdue,today,now,canManage,unmarked,tall,days,shared,onDays,onDone}:CardProps) {
  const [all,setAll]=useState(false),meli=channel==='mercadolibre',name=DISPATCH_NAMES[channel],later=items.length-overdue-today;
  return <section className={`p-card p-reveal p-dp-card is-${channel} ${tall?'is-tall':''}`} aria-label={`Para despachar: ${name}`}>
    <div className="p-dp-head">
      <div className="p-dp-name"><img src={LOGOS[channel]} alt=""/><div><h3>{name}</h3>{meli?<small>El plazo lo pone Mercado Libre</small>:<small>El plazo lo elegís vos</small>}</div></div>
      {!meli&&<div className="p-dp-days"><small>Mi plazo</small><span className="p-input"><RpSelect value={String(days)} disabled={!canManage} aria-label={shared?'Mi plazo para Tiendanube y Shopify':`Mi plazo para ${name}`} onChange={event=>onDays(Number(event.target.value))}>{DISPATCH_DAYS.map(value=><option key={value} value={String(value)}>{daysLabel(value)}</option>)}</RpSelect></span></div>}
    </div>
    {items.length>0&&<div className="p-shipSummary">
      {overdue>0&&<span className="p-chip p-r">{overdue===1?'1 atrasada':`${overdue} atrasadas`}</span>}
      {today>0&&<span className="p-chip p-a">{today===1?'1 vence hoy':`${today} vencen hoy`}</span>}
      {later>0&&<span className="p-chip p-n">{later===1?'1 con tiempo':`${later} con tiempo`}</span>}
    </div>}
    {!items.length&&<p className="p-shipEmpty">{unmarked?`En ${name} no marcás tus ventas como enviadas, así que no sabemos cuáles ya salieron. Cuando empieces a marcarlas, acá ves las que faltan.`:'No tenés nada para despachar acá.'}</p>}
    {items.length>0&&<ul className="p-shipList">{(all?items:items.slice(0,MAX_ROWS)).map(item=><Row key={item.orderId} item={item} now={now} canManage={canManage} onDone={onDone}/>)}</ul>}
    {items.length>MAX_ROWS&&<button type="button" className="p-linkBtn p-shipMore" onClick={()=>setAll(value=>!value)}>{all?'Ver menos':items.length-MAX_ROWS===1?'Ver 1 venta más':`Ver ${items.length-MAX_ROWS} ventas más`}</button>}
    {items.length>0&&<p className="p-shipFoot">{meli?'Si sale después de esa hora, cuenta como demora en tu reputación.':`Se cuenta en días hábiles desde que se cobró la venta. Cuando la marcás como enviada en ${name}, sale sola de acá.`}</p>}
  </section>;
}

function Row({item,now,canManage,onDone}:{item:DispatchItem;now:Date;canManage:boolean;onDone:OnDone}) {
  const channel=channelOf(item),number=numberOf(item),packed=(item.orders||1)>1;
  const main=<>
    <span className="p-shipMain"><b className="p-mono">{number}{item.url&&<ArrowUpRight className="p-i" aria-hidden="true"/>}</b><small><span translate="no">{item.title||'—'}</span>{item.items>1&&<> · <span>{`${item.items} unidades`}</span></>}</small>{packed&&<small>{`${item.orders} ventas en el mismo paquete`}</small>}{item.method&&<small translate="no">{item.method}</small>}</span>
    <span className="p-shipWhen"><small>{item.state==='overdue'?'Tenías hasta':'Tenés hasta'}</small><b>{item.shipBy?formatShipBy(item.shipBy,now,item.dayOnly):'Sin plazo informado'}</b></span>
  </>;
  return <li className={`p-shipRow is-${item.state}`}>
    {item.url?<a className="p-dp-open" href={item.url} target="_blank" rel="noopener noreferrer" title={`Abrir la venta en ${DISPATCH_NAMES[channel]}`}>{main}</a>:<div className="p-dp-open">{main}</div>}
    {channel!=='mercadolibre'&&canManage&&<button type="button" className="p-btn p-sm" onClick={()=>onDone({channel,orderId:item.orderId,name:number})}>Ya la despaché</button>}
  </li>;
}

const MAX_REVIEW=5;
function ReviewCard({rows,noNews,canManage,onDone}:{rows:ReviewRow[];noNews:DispatchChannel[];canManage:boolean;onDone:OnDone}) {
  if(!rows.length&&!noNews.length)return null;
  const unsent=rows.filter(row=>row.reason==='unsent'),stuck=rows.filter(row=>row.reason==='stuck');
  return <section className="p-card p-reveal p-dp-review" aria-label="Para revisar">
    <div className="p-cardHead"><div><h3><PackageCheck className="p-i" aria-hidden="true"/><span>Para revisar</span></h3></div></div>
    <ReviewList title="Cobradas que nunca figuraron como enviadas" help="Fijate si salieron. Si ya las mandaste, marcalas y no aparecen más." action="Ya la despaché" rows={unsent} canManage={canManage} onDone={onDone}/>
    <ReviewList title="Salieron hace mucho y no figuran entregadas" help="Puede que el envío esté trabado: preguntale al correo o al comprador." action="Ya llegó" rows={stuck} canManage={canManage} onDone={onDone}/>
    {noNews.map(channel=><p className="p-shipFoot" key={channel}>{`En ${DISPATCH_NAMES[channel]}, a la mayoría de tus envíos nunca les llega el aviso de «entregado», así que ahí no podemos decirte cuáles están trabados.`}</p>)}
  </section>;
}
type ReviewListProps={title:string;help:string;action:string;rows:Array<ReviewRow&{url?:string|null}>;canManage:boolean;onDone:OnDone};
function ReviewList({title,help,action,rows,canManage,onDone}:ReviewListProps) {
  const [all,setAll]=useState(false);
  if(!rows.length)return null;
  return <div className="p-dp-reviewList"><h4><span>{title}</span> <span className="p-chip p-n">{rows.length}</span></h4><p className="p-op-small">{help}</p>
    <ul className="p-shipList">{(all?rows:rows.slice(0,MAX_REVIEW)).map(row=>{
      const number=numberOf(row),when=row.reason==='unsent'?`Se cobró hace ${row.days} días`:row.sincePaid?`Se vendió hace ${row.days} días`:`Salió hace ${row.days} días`;
      const main=<><img src={LOGOS[row.channel]} alt={DISPATCH_NAMES[row.channel]}/><span className="p-shipMain"><b className="p-mono">{number}{row.url&&<ArrowUpRight className="p-i" aria-hidden="true"/>}</b><small translate="no">{row.title||'—'}</small></span><span className="p-dp-ago">{when}</span></>;
      return <li key={`${row.channel}:${row.orderId}`} className="p-shipRow">
        {row.url?<a className="p-dp-open" href={row.url} target="_blank" rel="noopener noreferrer" title={`Abrir la venta en ${DISPATCH_NAMES[row.channel]}`}>{main}</a>:<div className="p-dp-open">{main}</div>}
        {canManage&&<button type="button" className="p-btn p-sm" onClick={()=>onDone({channel:row.channel,orderId:row.orderId,name:number})}>{action}</button>}
      </li>;
    })}</ul>
    {rows.length>MAX_REVIEW&&<button type="button" className="p-linkBtn p-shipMore" onClick={()=>setAll(value=>!value)}>{all?'Ver menos':`Ver ${rows.length-MAX_REVIEW} más`}</button>}
  </div>;
}
