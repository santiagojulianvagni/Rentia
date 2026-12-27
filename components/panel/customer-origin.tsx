'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import RpSelect from './rp-select';
import { MAPPABLE_ORIGINS, MIN_SAMPLE, ORIGIN_INFO, WINDOW_MONTHS, type MappableOrigin, type SourceMap } from '../../lib/customer-origin';
import type { CustomerOriginPayload } from '../../server/customer-origin';
import '../../app/panel/area-origen.css';
import CardTable from './card-table';

// Valor por origen: cuánto te deja un cliente según por dónde llegó la primera vez, cuánto costó
// conseguirlo y en cuánto tiempo se recupera. Los números salen de /api/insights/origin (lib/customer-origin.ts).
type Data=CustomerOriginPayload;
type Origin=Data['origins'][number];

const S='p-org-';
const PLATFORM:Record<string,string>={meta:'Meta',google:'Google Ads',tiktok:'TikTok'};
const shortDate=(day:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(`${day}T12:00:00Z`));
const share=(part:number,total:number)=>total?`${Math.round(part/total*100)}%`:'0%';
const ofHundred=(rate:number)=>`${Math.round(rate*100)} de cada 100`;
const monthsLabel=(days:number)=>days===30?'En el primer mes':`En menos de ${days/30} meses`;

function paybackView(origin:Origin,money:(value:number)=>string):{text:string;tone:string;hint?:string} {
  const {cost,payback}=origin;
  if(!origin.customers&&origin.anonymous&&!origin.ad)return {text:'Falta el dato',tone:`${S}dim`,hint:'Sin el comprador no sabemos si vuelve.'};
  if(cost.status==='not_ad')return {text:'No pagaste publicidad',tone:`${S}dim`};
  if(cost.status==='no_spend')return {text:'Sin gasto en el período',tone:`${S}dim`};
  if(cost.status==='no_customers')return {text:'No se puede calcular',tone:`${S}red`,hint:`Gastaste ${money(cost.spend)} y ningún cliente nuevo llegó con UTM de ${PLATFORM[cost.channel||'']||'esa plataforma'}.`};
  if(!payback)return {text:'—',tone:`${S}dim`};
  if(payback.status==='first')return {text:'En la primera compra',tone:`${S}green`};
  if(payback.status==='days')return {text:monthsLabel(payback.days||30),tone:`${S}amber`};
  if(payback.status==='not_yet')return {text:'Todavía no se recupera',tone:`${S}red`,hint:`En ${Math.round((payback.checkedDays||0)/30)} meses lo que dejaron no alcanzó lo que costaron.`};
  return {text:'Todavía no sabemos',tone:`${S}dim`,hint:`Hacen falta al menos ${MIN_SAMPLE} clientes con 30 días desde su primera compra.`};
}

function costView(origin:Origin,money:(value:number)=>string):{text:string;tone?:string} {
  const {cost}=origin;
  if(!origin.customers&&origin.anonymous&&!origin.ad)return {text:'Falta el dato',tone:`${S}dim`};
  if(cost.status==='not_ad')return {text:'$ 0 en publicidad'};
  if(cost.status==='ok'&&cost.perCustomer!==null)return {text:money(cost.perCustomer)};
  if(cost.status==='no_spend')return {text:cost.connected?'Sin gasto':'Falta el dato',tone:`${S}dim`};
  return {text:'Falta el dato',tone:`${S}red`};
}

function OriginCard({origin,selected,onSelect,money}:{origin:Origin;selected:boolean;onSelect:()=>void;money:(value:number)=>string}) {
  const back=paybackView(origin,money),cost=costView(origin,money);
  const anonymousOnly=!origin.customers&&origin.anonymous;
  return <button type="button" className={`${S}card ${selected?`${S}on`:''}`} onClick={onSelect} aria-pressed={selected}>
    <h4><span className={`${S}dot`} style={{background:origin.color}}/>{origin.label}</h4>
    <div className={`${S}kvs`}>
      {anonymousOnly?<>
        <div><span>Clientes nuevos</span><b className={`${S}dim`}>Falta el dato</b></div>
        <div><span>Ventas en el plazo</span><b>{origin.anonymous!.orders.toLocaleString('es-AR')}</b></div>
        <div><span>Te deja cada venta</span><b>{money(origin.anonymous!.profitPerOrder)}</b></div>
        <div><span>Vuelven a comprar</span><b className={`${S}dim`}>Falta el dato</b></div>
      </>:<>
        <div><span>Clientes nuevos</span><b>{origin.customers.toLocaleString('es-AR')}</b></div>
        <div><span>Te deja la primera compra</span><b>{origin.first?money(origin.first.profit):'—'}</b></div>
        <div><span>{origin.valueShown?`Te deja en ${origin.valueShown.days} días`:'Te deja en 30 días'}</span><b className={origin.valueShown?undefined:`${S}dim`}>{origin.valueShown?money(origin.valueShown.profit):origin.customers?'Todavía no sabemos':'—'}</b></div>
        <div><span>Vuelven a comprar</span><b className={origin.repeatShown?undefined:`${S}dim`}>{origin.repeatShown?`${ofHundred(origin.repeatShown.rate||0)} en ${origin.repeatShown.days} días`:origin.customers?'Todavía no sabemos':'—'}</b></div>
      </>}
      <div><span>Te costó conseguirlo</span><b className={cost.tone}>{cost.text}</b></div>
      <div><span>Lo recuperás</span><b className={back.tone} title={back.hint}>{back.text}</b></div>
    </div>
  </button>;
}

const niceMax=(value:number)=>{if(value<=0)return 10000;const step=10**Math.floor(Math.log10(value));const steps=[1,2,2.5,5,10].map(item=>item*step);return steps.find(item=>item>=value)||value;};
const shortMoney=(value:number)=>value>=1_000_000?`$${(value/1_000_000).toLocaleString('es-AR',{maximumFractionDigits:1})}M`:value>=1000?`$${Math.round(value/1000)}k`:`$${Math.round(value)}`;

function Curve({origins,selected,money}:{origins:Origin[];selected:Origin;money:(value:number)=>string}) {
  const [hover,setHover]=useState<number|null>(null);
  // El dibujo usa el ancho real (en píxeles) para que los textos se lean igual en el celular.
  const box=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(1000);
  useEffect(()=>{const element=box.current;if(!element||typeof ResizeObserver==='undefined')return;const observer=new ResizeObserver(([entry])=>setWidth(Math.round(entry.contentRect.width)));observer.observe(element);return ()=>observer.disconnect();},[]);
  const lines=origins.filter(origin=>origin.curve.length);
  const W=Math.max(300,width),H=W<600?230:Math.round(Math.min(360,W*.32)),L=52,R=W<600?10:16,T=16,B=30;
  const maxDay=Math.max(30,...lines.flatMap(origin=>origin.curve.map(point=>point.days)));
  const cac=selected.cost.status==='ok'?selected.cost.perCustomer:null;
  const yMax=niceMax(Math.max(cac||0,...lines.flatMap(origin=>origin.curve.map(point=>point.profit)))*1.1);
  const x=(day:number)=>L+day/maxDay*(W-L-R),y=(value:number)=>T+(1-Math.max(0,value)/yMax)*(H-T-B);
  const ticks=[0,.25,.5,.75,1].map(part=>yMax*part);
  const days=Array.from(new Set(lines.flatMap(origin=>origin.curve.map(point=>point.days)))).sort((a,b)=>a-b);
  const xTicks=days.filter(day=>day===0||day%90===0||days.length<=5);
  const payback=selected.payback&&(selected.payback.status==='first'||selected.payback.status==='days')?selected.curve.find(point=>point.days===selected.payback!.days):null;
  const step=(W-L-R)/Math.max(1,maxDay/30);
  if(!lines.length)return <div ref={box} className="p-empty">Todavía no hay clientes nuevos para dibujar la curva.</div>;
  return <div ref={box} className={`${S}chart`} onMouseLeave={()=>setHover(null)}>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ganancia acumulada por cliente según de dónde vino">
      {ticks.map(value=><g key={value}><line x1={L} x2={W-R} y1={y(value)} y2={y(value)} className={`${S}grid`}/><text x={L-8} y={y(value)+4} textAnchor="end" className={`${S}axis`}>{shortMoney(value)}</text></g>)}
      {xTicks.map(day=><text key={day} x={x(day)} y={H-8} textAnchor="middle" className={`${S}axis`}>{day===0?'1ª compra':`día ${day}`}</text>)}
      {cac!==null&&<g><line x1={L} x2={W-R} y1={y(cac)} y2={y(cac)} className={`${S}cac`}/><text x={L+8} y={y(cac)-6} textAnchor="start" className={`${S}cacText`}>Lo que pagaste para traerlo: {money(cac)}</text></g>}
      {lines.map(origin=>{const on=origin.key===selected.key;return <g key={origin.key} opacity={on?1:.3}>
        {(()=>{const solid=origin.curve.filter(point=>point.eligible>=MIN_SAMPLE),tail=origin.curve.slice(Math.max(0,solid.length-1));const pts=(list:typeof origin.curve)=>list.map(point=>`${x(point.days)},${y(point.profit)}`).join(' ');return <>{solid.length>1&&<polyline fill="none" stroke={origin.color} strokeWidth={on?3:1.5} points={pts(solid)}/>}{tail.length>1&&<polyline fill="none" stroke={origin.color} strokeWidth={on?2:1} strokeDasharray="4 5" points={pts(tail)}/>}</>;})()}
        {on&&origin.curve.map(point=><circle key={point.days} cx={x(point.days)} cy={y(point.profit)} r={3.5} fill={point.eligible>=MIN_SAMPLE?origin.color:'#07111f'} stroke={origin.color} strokeWidth={1.5}/>)}
      </g>;})}
      {payback&&<circle cx={x(payback.days)} cy={y(payback.profit)} r="7" fill="#32d583" stroke="#06131f" strokeWidth="2"/>}
      {hover!==null&&<line x1={x(hover)} x2={x(hover)} y1={T} y2={H-B} className={`${S}cursor`}/>}
      {days.map(day=><rect key={day} x={x(day)-step/2} y={T} width={step} height={H-T-B} fill="transparent" onMouseEnter={()=>setHover(day)}/>)}
    </svg>
    {hover!==null&&(()=>{const point=selected.curve.find(item=>item.days===hover);return <div className={`${S}tip`} style={{left:`${x(hover)/W*100}%`,top:`${y(point?.profit||0)/H*100}%`}}>
      <b>{hover===0?'Primera compra':`A los ${hover} días`}</b>
      {lines.map(origin=>{const item=origin.curve.find(entry=>entry.days===hover);return item?<div key={origin.key}><span style={{color:origin.color}}>●</span> {origin.label}: {money(item.profit)} <i>· {item.eligible} {item.eligible===1?'cliente':'clientes'}</i></div>:null;})}
    </div>;})()}
  </div>;
}

export default function CustomerOrigin({money,canManage,onNavigate}:{money:(value:number)=>string;canManage:boolean;onNavigate?:(section:string)=>void}) {
  const [data,setData]=useState<Data|null>(null);
  const [error,setError]=useState(false);
  const [months,setMonths]=useState<number|null>(null);
  const [selected,setSelected]=useState<string|null>(null);
  const [draft,setDraft]=useState<SourceMap|null>(null);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState<string|null>(null);
  const [reload,setReload]=useState(0);
  const [completing,setCompleting]=useState<number|null>(null);
  const [completed,setCompleted]=useState<string|null>(null);
  useEffect(()=>{
    let cancelled=false;
    void Promise.resolve().then(()=>{if(!cancelled)setError(false);});
    fetch(`/api/insights/origin${months?`?months=${months}`:''}`,{cache:'no-store'}).then(async response=>{
      if(!response.ok)throw new Error();
      const result=await response.json() as Data;
      if(!cancelled){setData(result);setDraft(null);}
    }).catch(()=>{if(!cancelled)setError(true);});
    return ()=>{cancelled=true;};
  },[months,reload]);

  const shown=useMemo(()=>data?.origins.filter(origin=>origin.customers||origin.anonymous||origin.cost.spend>0)||[],[data]);
  const current=shown.find(origin=>origin.key===selected)||shown.find(origin=>origin.customers>0)||shown[0]||null;

  const save=async(body:{windowMonths?:number;sourceMap?:SourceMap})=>{
    setSaving(true);setMessage(null);
    try {
      const response=await fetch('/api/insights/origin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      if(!response.ok)throw new Error();
      if(body.sourceMap)setMessage('Guardado. Recalculamos con tus cambios.');
      setReload(value=>value+1);
    } catch {setMessage('No pudimos guardar. Probá de nuevo en un momento.');}
    finally {setSaving(false);}
  };
  // Busca en Tiendanube el origen de las ventas viejas, de a tandas, hasta que no queda ninguna.
  const complete=async()=>{
    if(completing!==null||!data)return;
    let left=data.pendingOrigins,found=0;
    setCompleting(left);setCompleted(null);
    try {
      while(left>0){
        const response=await fetch('/api/insights/origin/complete',{method:'POST'});
        if(!response.ok)throw new Error();
        const result=await response.json() as {found:number;left:number};
        found+=result.found;
        if(result.left>=left)throw new Error();
        left=result.left;setCompleting(left);
      }
      setCompleted(found===0?'Listo: revisamos tus ventas anteriores y ninguna había llegado con UTM.':found===1?'Listo: encontramos el origen de 1 venta anterior.':`Listo: encontramos el origen de ${found.toLocaleString('es-AR')} ventas anteriores.`);
    } catch {setCompleted('No pudimos terminar de buscar en Tiendanube. Lo que encontramos quedó guardado: probá de nuevo en un rato.');}
    setCompleting(null);setReload(value=>value+1);
  };
  const chooseWindow=(value:number)=>{
    if(canManage){setMonths(null);void save({windowMonths:value});}
    else setMonths(value);
  };
  const activeMonths=data?.months??months??12;
  const map=draft??data?.settings.sourceMap??{};
  const dirty=draft!==null&&JSON.stringify(draft)!==JSON.stringify(data?.settings.sourceMap||{});

  const cov=data?.coverage;
  const knownShare=cov&&cov.orders?(cov.withUtm+cov.channel)/cov.orders:0;
  const segments=cov?[
    {label:'Con UTM',value:cov.withUtm,color:'#3b8cff'},
    {label:'Mercado Libre y local',value:cov.channel,color:'#f5c451'},
    {label:'Llegaron sin UTM',value:cov.untagged,color:'#21d4c2'},
    {label:'Sin dato de origen',value:cov.unknown,color:'#5b6b7d'},
  ]:[];

  return <>
    <div className="p-head"><div><div className="p-eyebrow">CLIENTES · SEGÚN DE DÓNDE VINO</div><h1>Valor por cliente</h1><p>Cuánto te deja un cliente según por dónde llegó a comprar la primera vez, cuánto te costó conseguirlo y en cuánto tiempo lo recuperás.</p></div>
      <div className={`${S}window`}><small>Clientes nuevos de los últimos</small><div className="p-tabs" role="tablist" aria-label="Plazo">{WINDOW_MONTHS.map(value=><button key={value} type="button" role="tab" aria-selected={activeMonths===value} className={activeMonths===value?'p-on':undefined} disabled={saving} onClick={()=>chooseWindow(value)}>{value} meses</button>)}</div></div>
    </div>
    {error&&<div className="p-notice p-warning" role="alert"><div><b>No pudimos calcular el valor por origen</b><p>Recargá la página para intentar de nuevo.</p></div></div>}
    {!data&&!error&&<div className="p-empty">Calculando de dónde vienen tus clientes…</div>}
    {data&&cov&&<>
      {data.historyFrom&&<div className="p-note">Tu plan muestra desde el <b>{shortDate(data.historyFrom)}</b>: los clientes anteriores no entran en la cuenta.</div>}
      <div className={`p-card p-reveal ${S}cover`}>
        <div className="p-cardHead"><div><span className="p-eyebrowS">DE DÓNDE SABEMOS QUE VIENEN</span>
          <h3>{cov.orders?`De ${cov.orders.toLocaleString('es-AR')} ventas desde el ${shortDate(data.windowDay)}, sabemos de dónde vino el ${share(cov.withUtm+cov.channel,cov.orders)}`:'Todavía no hay ventas en este plazo'}</h3>
          <span className="p-sub">{data.newCustomers.toLocaleString('es-AR')} clientes nuevos{data.unknownCustomers?` · de ${data.unknownCustomers.toLocaleString('es-AR')} falta el dato de origen`:''}{data.returningOrders?` · ${data.returningOrders.toLocaleString('es-AR')} ventas de clientes que ya tenías antes`:''}</span></div></div>
        {cov.orders>0&&<>
          <div className={`${S}bar`} role="img" aria-label={`Sabemos el origen del ${Math.round(knownShare*100)}% de las ventas`}>{segments.filter(item=>item.value>0).map(item=><i key={item.label} style={{width:`${item.value/cov.orders*100}%`,background:item.color}} title={`${item.label}: ${item.value}`}/>)}</div>
          <ul className={`${S}legend`}>{segments.map(item=><li key={item.label}><span className={`${S}dot`} style={{background:item.color}}/>{item.label}<b>{share(item.value,cov.orders)}</b></li>)}</ul>
        </>}
        <div className={`${S}facts`}>
          {cov.unknown>0&&<p><b>Sin dato de origen:</b> ventas que Rentia leyó antes del 30 de noviembre de 2026, cuando empezó a guardar las UTM. Esos clientes no entran en las tarjetas.</p>}
          {canManage&&data.pendingOrigins>0&&<div className={`${S}complete`}>
            <button type="button" className="p-btn p-small" disabled={completing!==null} onClick={()=>void complete()}>{completing!==null?`Buscando… faltan ${completing.toLocaleString('es-AR')}`:'Buscar el origen de las ventas anteriores'}</button>
            <span>Le preguntamos a Tiendanube por dónde llegó cada compra. Tus ventas, costos y ganancia no cambian.</span>
          </div>}
          {completed&&<p role="status"><b>{completed}</b></p>}
          {cov.untagged>0&&<p><b>Llegaron sin UTM:</b> la tienda no nos dice si vinieron de Google sin pagar, de Instagram, recomendados o de un anuncio sin UTM. <button type="button" className={S+'link'} onClick={()=>onNavigate?.('publicidad')}>Poné UTM en tus anuncios</button> para separarlos.</p>}
          {cov.anonymous>0&&<p><b>{cov.anonymous.toLocaleString('es-AR')} ventas sin cliente identificado</b> (Mercado Libre o el local): no sabemos si son clientes nuevos ni si vuelven.</p>}
          {cov.costsMissing>0&&<p className={S+'warn'}><b>{cov.costsMissing.toLocaleString('es-AR')} ventas de estos clientes no tienen el costo de algún producto:</b> lo que te dejan puede ser menos. <button type="button" className={S+'link'} onClick={()=>onNavigate?.('costos')}>Completar costos</button></p>}
        </div>
      </div>

      {shown.length>0&&current&&<>
        <div className={`${S}cards`}>{shown.map(origin=><OriginCard key={origin.key} origin={origin} selected={origin.key===current.key} onSelect={()=>setSelected(origin.key)} money={money}/>)}</div>

        <div className="p-card p-reveal" style={{marginBottom:16}}>
          <div className="p-cardHead"><div><span className="p-eyebrowS">LO QUE TE VA DEJANDO UN CLIENTE</span><h3>{current.label}</h3><span className="p-sub">{current.note}</span></div></div>
          <Curve origins={shown} selected={current} money={money}/>
          {current.cost.status==='ok'&&current.breakEvenCost!==null&&<div className="p-note" style={{marginTop:12,marginBottom:0}}>
            Para que un cliente que llegó por {current.label} se pague en la primera compra, conseguirlo tiene que costarte <b>{money(current.breakEvenCost)}</b> o menos. Desde el {shortDate(data.costSince)} te costó <b>{money(current.cost.perCustomer||0)}</b> ({money(current.cost.spend)} ÷ {current.cost.customers} {current.cost.customers===1?'cliente':'clientes'}).
          </div>}
          {current.cost.status==='no_customers'&&<div className="p-note" style={{marginTop:12,marginBottom:0}}>Desde el {shortDate(data.costSince)} invertiste <b>{money(current.cost.spend)}</b> en {PLATFORM[current.cost.channel||'']} y ningún cliente nuevo entró con UTM de esa plataforma. Revisá que tus anuncios tengan UTM.</div>}
          <p className={`${S}fine`}>El tramo punteado y los puntos vacíos tienen menos de {MIN_SAMPLE} clientes con esa antigüedad: tomalos con pinzas. Los montos están en pesos de cada momento, sin ajustar por inflación.</p>
        </div>

        <div className="p-card p-reveal" style={{marginBottom:16}}>
          <div className="p-cardHead"><div><span className="p-eyebrowS">TODOS LOS NÚMEROS</span><h3>Por origen, a 30, 90 y 180 días</h3><span className="p-sub">“Te deja” es la ganancia de sus compras, sumadas hasta ese día, antes de publicidad y gastos fijos. Entre paréntesis, cuántos clientes ya tienen esa antigüedad.</span></div></div>
          <CardTable><table className={`${S}table`}>
            <thead><tr><th>Origen</th><th className="p-r">Clientes</th><th className="p-r">Primera compra</th><th className="p-r">Te deja la 1ª</th>{[30,90,180].map(days=><th key={days} className="p-r">A {days} días</th>)}<th className="p-r">Vuelven (90 días)</th><th className="p-r">Costo por cliente</th><th className="p-r">Lo recuperás</th></tr></thead>
            <tbody>{shown.map(origin=>{const repeat=origin.repeat.find(item=>item.days===90);const back=paybackView(origin,money);const cost=costView(origin,money);return <tr key={origin.key} className={origin.key===current.key?`${S}rowOn`:undefined} onClick={()=>setSelected(origin.key)}>
              <td><span className={`${S}dot`} style={{background:origin.color}}/>{origin.label}</td>
              <td className="p-r p-mono">{origin.customers?origin.customers.toLocaleString('es-AR'):<span className={`${S}dim`} title="Falta el dato del comprador">—</span>}</td>
              <td className="p-r p-mono">{origin.first?money(origin.first.revenue):'—'}</td>
              <td className="p-r p-mono">{origin.first?money(origin.first.profit):origin.anonymous?money(origin.anonymous.profitPerOrder):'—'}</td>
              {origin.horizons.map(item=><td key={item.days} className="p-r p-mono">{item.eligible>=MIN_SAMPLE?money(item.profit):<span className={`${S}dim`} title={`Hacen falta ${MIN_SAMPLE} clientes con ${item.days} días`}>{item.eligible?`(${item.eligible})`:'—'}</span>}{item.eligible>=MIN_SAMPLE&&<small className={`${S}n`}> ({item.eligible})</small>}</td>)}
              <td className="p-r p-mono">{repeat&&repeat.eligible>=MIN_SAMPLE&&repeat.rate!==null?`${Math.round(repeat.rate*100)}%`:<span className={`${S}dim`}>—</span>}</td>
              <td className={`p-r p-mono ${cost.tone||''}`}>{cost.text}</td>
              <td className={`p-r ${back.tone}`} title={back.hint}>{back.text}</td>
            </tr>;})}</tbody>
          </table></CardTable>
        </div>
      </>}

      {data.sources.length>0&&<div className="p-card p-reveal" style={{marginBottom:16}}>
        <div className="p-cardHead"><div><span className="p-eyebrowS">CÓMO LEEMOS TUS UTM</span><h3>¿De dónde es cada fuente?</h3><span className="p-sub">Si una utm_source quedó en el lugar equivocado (por ejemplo, la de tu influencer o tu herramienta de mails), elegí de dónde es. Cambia el origen de esos clientes y el costo por cliente.</span></div></div>
        <ul className={`${S}sources`}>{data.sources.slice(0,20).map(item=><li key={item.source}>
          <code>{item.source}</code><span className={`${S}dim`}>{item.customers} {item.customers===1?'cliente':'clientes'}</span>
          <RpSelect aria-label={`Origen de ${item.source}`} value={map[item.source]||''} disabled={!canManage||saving} onChange={event=>{const next={...map};if(event.target.value)next[item.source]=event.target.value as MappableOrigin;else delete next[item.source];setDraft(next);}}>
            <option value="">{`Automático (${ORIGIN_INFO[item.origin].label})`}</option>
            {MAPPABLE_ORIGINS.map(key=><option key={key} value={key}>{ORIGIN_INFO[key].label}</option>)}
          </RpSelect>
        </li>)}</ul>
        {canManage?<div className={`${S}actions`}><button type="button" className="p-btn p-primary" disabled={!dirty||saving} onClick={()=>void save({sourceMap:map})}>{saving?'Guardando…':'Guardar cambios'}</button>{message&&<span className={`${S}dim`} role="status">{message}</span>}</div>
          :<p className={`${S}fine`}>Los cambios los hace quien tenga permiso para editar Ventas y clientes.</p>}
      </div>}

      <details className={`p-card ${S}how`}>
        <summary>Cómo calculamos cada número</summary>
        <ul>
          <li><b>Cliente nuevo:</b> su primera compra paga del historial que tiene Rentia cae en el plazo elegido. Mercado Libre no comparte quién compra, así que esas ventas no suman clientes.</li>
          <li><b>De dónde vino:</b> el origen de su primera compra, según las UTM de la página por la que entró a tu tienda (Tiendanube o Shopify). Un clic de Facebook o Instagram con la marca de Meta (fbclid) cuenta como anuncio de Meta. Los clics de Google con solo gclid todavía no se guardan.</li>
          <li><b>Te deja:</b> la ganancia de cada venta que calcula Rentia (venta menos productos, envío, comisiones, impuestos y gastos por venta), antes de publicidad y gastos fijos.</li>
          <li><b>A los 30, 90 y 180 días:</b> lo que dejó en promedio cada cliente sumando todas sus compras hasta ese día, solo entre los clientes que ya cumplieron ese tiempo (con al menos {MIN_SAMPLE}).</li>
          <li><b>Costo por cliente:</b> lo que invertiste en esa plataforma desde el {shortDate(data.costSince)} (las cuentas que suma el Dashboard y lo cargado a mano) dividido por los clientes nuevos que llegaron por esos anuncios desde ese día. Ese gasto también trajo compras de clientes que ya tenías.</li>
          <li><b>Lo recuperás:</b> el primer momento en que lo que dejó en promedio un cliente alcanza lo que costó conseguirlo. Lo medimos cada 30 días.</li>
        </ul>
      </details>
    </>}
  </>;
}

