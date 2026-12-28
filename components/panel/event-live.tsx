'use client';

// Modo evento en vivo: mientras pasa el evento, ventas y ganancia contra la meta, ventas por hora contra un
// día normal, ritmo de la publicidad, stock que se agota y lo más vendido. Al terminar, el resultado y la
// comparación con la edición anterior. Las cuentas están en lib/sales-event-live.ts.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import '../../app/panel/area-evento-en-vivo.css';
import { REFRESH_MS, adAdvice, adPace, adReturn, argentinaClock, compareEditions, dayHours, daySoFar, daysBetween, eventClock, freshnessLabel, lastHour, liveForecast, normalCurve, previousEdition, reliableCurve, slotTotal, stockRisks, whenLabel, type HourSlot, type LiveEvent } from '../../lib/sales-event-live';
import { MIN_NORMAL_ORDERS, missingCosts, rangeDays, type EventMetrics, type EventQuality, type EventRow } from '../../lib/sales-events';
import { pointsText } from '../../lib/week-compare';
import CardTable from './card-table';

type Money=(value:number)=>string;
export type LivePayload={event:LiveEvent;now:string;normalDays:string[];eventSlots:HourSlot[];normalSlots:HourSlot[];products:Array<{name:string;units:number;revenue:number}>;stock:Array<{name:string;sku:string|null;stock:number|null;unitsSold:number}>;freshness:{sales:string|null;ads:string|null};historyFrom:string|null};
type Metrics=EventMetrics&{totalAdSpend:number};

const nf=new Intl.NumberFormat('es-AR',{maximumFractionDigits:0});
const pct=(value:number)=>`${new Intl.NumberFormat('es-AR',{maximumFractionDigits:value<0.1?1:0}).format(value*100)}%`;
const times=(value:number)=>`${value.toFixed(value>=10?0:1).replace('.',',')}`;
const ratio=(value:number)=>`${value.toFixed(2).replace('.',',')}x`;
const dayLabel=new Intl.DateTimeFormat('es-AR',{weekday:'short',day:'numeric',timeZone:'UTC'});
const shortDay=(day:string)=>dayLabel.format(new Date(`${day}T12:00:00Z`));
const getJson=async<T,>(url:string):Promise<T|null>=>{const response=await fetch(url,{cache:'no-store'}).catch(()=>null);return response?.ok?response.json() as Promise<T>:null;};

async function metricsFor(start:string,end:string) {
  const data=await getJson<{metrics:Metrics;historyFrom?:string|null;quality?:EventQuality}>(`/api/dashboard?start=${start}&end=${end}`);
  return data?{metrics:data.metrics,historyFrom:data.historyFrom||null,missing:missingCosts(data.quality)}:null;
}

// Carga los datos del evento y, si está en curso, los vuelve a pedir cada minuto mientras la pestaña se ve
// (solo cuando cambió algo: lo dice /api/dashboard/version, una consulta liviana).
function useEventData(event:LiveEvent,live:boolean) {
  const [data,setData]=useState<LivePayload|null>(null);
  const [metrics,setMetrics]=useState<{metrics:Metrics;historyFrom:string|null;missing:number}|null>(null);
  const [error,setError]=useState(false);
  const [now,setNow]=useState(()=>Date.now());
  const version=useRef<string|null>(null);
  const failed=useRef(false);
  const load=useCallback(async()=>{
    const [payload,result]=await Promise.all([getJson<LivePayload>(`/api/events/live?id=${event.id}`),metricsFor(event.start,event.end)]);
    if(!payload||!result){failed.current=true;setError(true);return;}
    failed.current=false;setError(false);setData(payload);setMetrics(result);setNow(Date.now());
  },[event.id,event.start,event.end]);
  useEffect(()=>{void Promise.resolve().then(load);},[load]);
  useEffect(()=>{
    if(!live)return;
    let busy=false;
    const tick=async()=>{
      if(busy||document.visibilityState!=='visible')return;
      busy=true;setNow(Date.now());
      try {
        // Si la última carga falló, reintenta en este minuto aunque los datos no hayan cambiado.
        if(failed.current){await load();return;}
        const current=(await getJson<{version:string}>('/api/dashboard/version'))?.version||null;
        if(current&&current!==version.current){const first=version.current===null;version.current=current;if(!first)await load();}
      } finally {busy=false;}
    };
    void tick();
    const timer=window.setInterval(()=>void tick(),REFRESH_MS);
    const onVisible=()=>{if(document.visibilityState==='visible')void tick();};
    document.addEventListener('visibilitychange',onVisible);
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
  },[live,load]);
  return {data,metrics,error,now,reload:load};
}

// Barras: ventas de cada hora del día elegido. Línea punteada: un día normal del mismo día de la semana.
// Aviso de algo que no cargó, con el botón para volver a pedirlo.
export function RetryNotice({title,text,onRetry}:{title:string;text?:string;onRetry:()=>void}) {
  return <div className="p-notice p-warning" role="alert"><div><b>{title}</b>{text&&<p>{text}</p>}</div><button type="button" className="p-btn p-small" onClick={onRetry}>Reintentar</button></div>;
}
// Sin un día normal confiable se dice por qué: no hay ventas en esas semanas o hay muy pocas.
function NoNormalDays({sample,historyFrom,live}:{sample:number;historyFrom:string|null;live:boolean}) {
  return <p className="p-sub" style={{marginTop:6}}>{sample>0?(sample===1?'En las 4 semanas normales hubo solo 1 orden: no alcanza para saber cómo es un día normal.':`En las 4 semanas normales hubo solo ${nf.format(sample)} órdenes: no alcanza para saber cómo es un día normal.`):historyFrom?'No hay ventas en las 4 semanas anteriores al evento que muestra tu plan.':'No hay ventas en las 4 semanas anteriores al evento.'}{live?' Repartimos la meta pareja entre todas las horas.':''}</p>;
}
function HourChart({hours,currentHour,money}:{hours:ReturnType<typeof dayHours>;currentHour:number|null;money:Money}) {
  const [hover,setHover]=useState<number|null>(null);
  // En el celular el gráfico se desplaza de costado: arranca mostrando la hora actual.
  const scroller=useRef<HTMLDivElement>(null);
  useEffect(()=>{const box=scroller.current;if(box&&currentHour!==null&&box.scrollWidth>box.clientWidth)box.scrollLeft=Math.max(0,(currentHour+1)/24*box.scrollWidth-box.clientWidth*0.8);},[currentHour]);
  const W=720,H=210,L=74,R=10,T=10,B=26,bw=(W-L-R)/24;
  const max=Math.max(1,...hours.map(hour=>Math.max(hour.revenue,hour.normal)))*1.1;
  const y=(value:number)=>T+(1-value/max)*(H-T-B);
  const passed=(hour:number)=>currentHour===null||hour<=currentHour;
  const line=hours.map((hour,index)=>`${index?'L':'M'}${(L+index*bw).toFixed(1)},${y(hour.normal).toFixed(1)}H${(L+(index+1)*bw).toFixed(1)}`).join('');
  const shown=hover===null?null:hours[hover],withNormal=hours.some(hour=>hour.normal>0);
  return <><div className="p-ev-chartScroll" ref={scroller}><div className="p-ev-chart" onMouseLeave={()=>setHover(null)}>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ventas por hora contra un día normal">
      {[0,0.5,1].map(f=><g key={f}><line x1={L} x2={W-R} y1={y(max*f/1.1)} y2={y(max*f/1.1)} stroke="rgba(255,255,255,.07)"/><text x={L-6} y={y(max*f/1.1)+4} textAnchor="end" fill="#7890a5" fontSize="11">{money(max*f/1.1)}</text></g>)}
      {hours.map((hour,index)=><rect key={index} x={L+index*bw+2} y={y(passed(index)?hour.revenue:0)} width={bw-4} height={H-B-y(passed(index)?hour.revenue:0)} rx="3"
        fill={index===currentHour?'rgba(33,212,194,.55)':'#21d4c2'} opacity={hover===null||hover===index?1:.55}/>)}
      {withNormal&&<path d={line} fill="none" stroke="#f5c451" strokeWidth="1.5" strokeDasharray="4 4"/>}
      {hours.map((_,index)=><rect key={`h${index}`} x={L+index*bw} y={T} width={bw} height={H-T-B} fill="transparent" onMouseEnter={()=>setHover(index)} onFocus={()=>setHover(index)} tabIndex={0} aria-label={`${index} a ${index+1} h`}/>)}
      {[0,6,12,18,23].map(index=><text key={index} x={L+index*bw+bw/2} y={H-8} textAnchor="middle" fill="#7890a5" fontSize="11">{index} h</text>)}
    </svg>
    {shown&&hover!==null&&<div className="p-ev-tip" style={{left:`${(L+hover*bw+bw/2)/W*100}%`,top:`${y(Math.max(passed(hover)?shown.revenue:0,shown.normal))/H*100}%`}}>
      <b>{hover} a {hover+1} h{hover===currentHour?' (en curso)':''}</b>
      {passed(hover)?<>{money(shown.revenue)} · {nf.format(shown.orders)} {shown.orders===1?'orden':'órdenes'}<br/></>:<>Todavía no pasó<br/></>}
      {withNormal&&<>Un día normal a esta hora: {money(shown.normal)}</>}
    </div>}
    </div></div>
    <div className="p-ev-legend"><span><i style={{background:'#21d4c2'}}/>Ventas del evento</span>{withNormal&&<span><i className="p-ev-dash"/>Un día normal (mismo día de la semana)</span>}</div>
  </>;
}

function TopProducts({products,money,finished=false}:{products:LivePayload['products'];money:Money;finished?:boolean}) {
  const max=Math.max(1,...products.map(product=>product.revenue));
  return <div className="p-card">
    <h3>Lo más vendido</h3>
    <div className="p-sub">{finished?'Por ventas en todo el evento.':'Por ventas desde que empezó el evento.'}</div>
    {products.length?<ol className="p-ev-top">{products.map((product,index)=><li key={product.name}>
      <em>{index+1}</em><span><b title={product.name}>{product.name}</b><i style={{width:`${Math.max(4,product.revenue/max*100)}%`}}/></span>
      <strong>{money(product.revenue)}<small>{nf.format(product.units)} {product.units===1?'unidad':'unidades'}</small></strong>
    </li>)}</ol>:<p className="p-sub" style={{marginTop:10}}>Todavía no hay ventas en el evento.</p>}
  </div>;
}

function DayTabs({days,value,onChange,today}:{days:string[];value:string;onChange:(day:string)=>void;today:string}) {
  if(days.length<2)return null;
  return <div className="p-tabs p-ev-days" role="tablist" aria-label="Día del evento">{days.map((day,index)=><button type="button" role="tab" key={day} aria-selected={day===value} className={day===value?'p-on':''} disabled={day>today} onClick={()=>onChange(day)}>Día {index+1} · {shortDay(day)}</button>)}</div>;
}

function HowItWorks({live}:{live:boolean}) {
  return <details className="p-ev-how">
    <summary>Cómo se calcula cada número</summary>
    <ul>
      <li><b>Vendido:</b> órdenes pagadas y no canceladas desde las 0 h del primer día del evento (hora de Argentina), como en el Dashboard.</li>
      <li><b>Ganancia:</b> ventas menos productos, envíos, comisiones, impuestos y publicidad. Sin gastos fijos, porque se pagan igual haya evento o no.</li>
      <li><b>Un día normal:</b> el promedio de cada hora en los mismos días de la semana de las 4 semanas anteriores al evento, salteando la semana previa.</li>
      {live&&<li><b>Lo planeado:</b> la meta repartida por hora como se reparten tus ventas en un día normal.</li>}
      {live&&<li><b>Si seguís así:</b> lo vendido más lo que falta del evento en días normales, multiplicado por cuántas veces lo normal venís vendiendo.</li>}
      {live&&<li><b>Ritmo de la publicidad:</b> cuánto del presupuesto se gastó contra cuánto del evento pasó.</li>}
      <li><b>La publicidad rinde</b> si cada $1 en anuncios trae más ventas que 1 ÷ tu margen antes de publicidad.</li>
      {live&&<li><b>Stock:</b> unidades vendidas desde que empezó el evento ÷ días que pasaron = lo que vendés por día. Se agota si no te alcanza hasta el final.</li>}
    </ul>
  </details>;
}

// Vista en vivo de un evento en curso.
export default function EventLive({event,money,canManage,onEdit,onCosts}:{event:LiveEvent;money:Money;canManage:boolean;onEdit:()=>void;onCosts:()=>void}) {
  const {data,metrics,error,now,reload}=useEventData(event,true);
  const clock=eventClock(event.start,event.end,now);
  const days=useMemo(()=>daysBetween(event.start,event.end),[event.start,event.end]);
  const [pickedDay,setPickedDay]=useState<string|null>(null);
  const day=pickedDay&&pickedDay<=clock.today?pickedDay:days.includes(clock.today)?clock.today:days[days.length-1];
  const curve=useMemo(()=>data?reliableCurve(normalCurve(data.normalSlots,data.normalDays)):null,[data]);

  if(error&&!data)return <RetryNotice title="No pudimos cargar el evento en vivo" text="Volvemos a probar solos en un minuto." onRetry={()=>void reload()}/>;
  if(!data||!metrics||!curve)return <div className="p-card p-ev-live p-loading" aria-busy="true"><span className="p-sub">Cargando el evento en vivo…</span></div>;

  const m=metrics.metrics,sold=m.revenue;
  const forecast=liveForecast({start:event.start,end:event.end,now,sold,hourlySold:slotTotal(data.eventSlots),curve,goal:event.goal});
  const profit=m.profit+m.fixedCosts;
  const todaySlots=data.eventSlots.filter(slot=>slot.day===clock.today);
  const ordersToday=todaySlots.reduce((sum,slot)=>sum+slot.orders,0),revenueToday=slotTotal(todaySlots);
  const last=lastHour(data.eventSlots,curve,now);
  const ads=adReturn({revenue:m.revenue,profitBeforeAds:m.profitBeforeAds,adSpend:m.totalAdSpend});
  const pace=adPace({spent:m.totalAdSpend,budget:event.budget,elapsedHours:clock.elapsedHours,totalHours:clock.totalHours});
  const advice=adAdvice({tone:ads.tone,pace:pace.tone,elapsedHours:clock.elapsedHours,orders:m.orders,adSpend:m.totalAdSpend});
  const risks=stockRisks(data.stock,clock,now);
  const hours=dayHours(data.eventSlots,day,curve);
  const goal=forecast.goal;
  const soldShare=goal?Math.min(100,goal.share*100):0,projectionShare=goal&&forecast.projection!==null?Math.min(100,forecast.projection/goal.value*100):soldShare;
  const salesFresh=freshnessLabel(data.freshness.sales,now),adsFresh=freshnessLabel(data.freshness.ads,now);
  const lastLabel=`${last.hour} a ${last.hour+1} h`;

  return <div className="p-card p-ev-live p-reveal">
    <div className="p-ev-row" style={{marginBottom:6}}>
      <span className="p-ev-dot"><i/>EN VIVO</span>
      <h3 className="p-ev-title">{event.name} · <span>día {clock.dayIndex} de {clock.days}</span></h3>
      <span className="p-ev-spacer"/>
      <span className="p-ev-dim" title="Los números están tan al día como la última sincronización con tus tiendas">{salesFresh||'Sin datos de sincronización todavía'} · se actualiza solo cada minuto</span>
      {canManage&&<button type="button" className="p-btn p-small" onClick={onEdit}><Pencil className="p-i" aria-hidden="true"/>Meta y presupuesto</button>}
    </div>

    <div className="p-ev-row" style={{alignItems:'flex-end',marginTop:10}}>
      <div><div className="p-ev-muted">Vendido en el evento</div><div className="p-ev-big">{money(sold)}</div></div>
      <span className="p-ev-spacer"/>
      {goal?<div style={{textAlign:'right'}}>
        <div className="p-ev-muted">Meta: {money(goal.value)}</div>
        <b className={goal.ahead>=0?'p-ev-green':'p-ev-amber'}>{goal.ahead>=0?`Vas ${money(goal.ahead)} arriba de lo planeado`:`Vas ${money(-goal.ahead)} abajo de lo planeado`}</b>
      </div>:<div style={{textAlign:'right'}}>
        <div className="p-ev-muted">Sin meta cargada</div>
        {canManage?<button type="button" className="p-btn p-small" onClick={onEdit}>Cargar una meta</button>:<span className="p-ev-dim">La carga quien puede editar Ventas.</span>}
      </div>}
    </div>
    {goal&&<div className="p-ev-goal" role="img" aria-label={`${pct(goal.share)} de la meta`}>
      <i style={{width:`${soldShare}%`}}/>
      <u style={{left:`${soldShare}%`,width:`${Math.max(0,projectionShare-soldShare)}%`}}/>
      <s style={{left:`calc(${Math.min(100,forecast.expectedShare*100)}% - 1px)`}} title="Lo planeado a esta hora"/>
    </div>}
    <div className="p-ev-row p-ev-dim" style={{marginTop:goal?0:8}}>
      {goal&&<span>{pct(goal.share)} de la meta · la rayita blanca es lo planeado a esta hora</span>}
      {!goal&&forecast.lift!==null&&<span>Venís vendiendo {times(forecast.lift)} veces un día normal</span>}
      <span className="p-ev-spacer"/>
      {forecast.projection!==null?<span>Si seguís así cerrás en <b className="p-ev-strong">{money(forecast.projection)}</b>{goal&&goal.reaches!==null?` (${goal.reaches?'llegás':'no llegás'})`:''}</span>
        :<span>Todavía es temprano para proyectar: esperamos 2 horas de evento.</span>}
    </div>

    <div className="p-ev-minis">
      <div className="p-ev-mini"><small>Ganancia del evento</small><b className={profit>=0?'p-ev-cyan':'p-ev-red'}>{money(profit)}</b><span>{metrics.missing?<button type="button" className="p-linkBtn" onClick={onCosts}>{metrics.missing===1?'Falta el costo de 1 venta: puede ser menos':`Falta el costo de ${metrics.missing} ventas: puede ser menos`}</button>:'Después de costos y publicidad'}</span></div>
      <div className="p-ev-mini"><small>Órdenes de hoy</small><b>{nf.format(ordersToday)}</b><span>{ordersToday?`Ticket de ${money(revenueToday/ordersToday)}`:'Todavía ninguna'}</span></div>
      <div className="p-ev-mini"><small>Última hora ({lastLabel})</small><b>{money(last.revenue)}</b><span>{last.times!==null?(last.revenue?`${times(last.times)} veces esa hora en un día normal`:'Sin ventas en esa hora'):forecast.withHistory?'Un día normal no vende a esa hora':'Sin días normales para comparar'}</span></div>
      <div className="p-ev-mini"><small>Publicidad del evento</small><b>{money(m.totalAdSpend)}</b><span>{ads.roas!==null&&ads.breakEven!==null?`Rinde ${ratio(ads.roas)} · necesitás ${ratio(ads.breakEven)}`:ads.roas!==null?`Rinde ${ratio(ads.roas)}`:'Sin publicidad cargada en el evento'}</span></div>
    </div>

    <div className="p-ev-split">
      <div className="p-card">
        <h3>Ventas por hora</h3>
        <div className="p-sub">{!forecast.withHistory?'Lo que vendiste en cada hora del evento.':<>Barras: el día del evento. Línea punteada: un {new Intl.DateTimeFormat('es-AR',{weekday:'long',timeZone:'UTC'}).format(new Date(`${day}T12:00:00Z`))} normal tuyo.</>}</div>
        <DayTabs days={days} value={day} onChange={setPickedDay} today={clock.today}/>
        <HourChart hours={hours} currentHour={day===clock.today?clock.hour:null} money={money}/>
        {!forecast.withHistory&&<NoNormalDays sample={curve.sample} historyFrom={data.historyFrom} live/>}
      </div>

      <div className="p-ev-stack">
        <div className="p-card">
          <h3>Ritmo de la publicidad</h3>
          {pace.spentShare!==null&&event.budget?<>
            <div className="p-sub">Presupuesto del evento: {money(event.budget)}</div>
            <div className="p-ev-pace" role="img" aria-label={`Gastado ${pct(pace.spentShare)} del presupuesto; pasó ${pct(pace.timeShare)} del evento`}>
              <i className={pace.spentShare>1?'p-ev-over':''} style={{width:`${Math.min(100,pace.spentShare*100)}%`}}/>
              <s style={{left:`calc(${pace.timeShare*100}% - 1px)`}} title="Dónde deberías estar según el tiempo que pasó"/>
            </div>
            <div className="p-ev-row p-ev-dim"><span>Gastado {money(m.totalAdSpend)} ({pct(pace.spentShare)})</span><span className="p-ev-spacer"/><span>Pasó {pct(pace.timeShare)} del evento</span></div>
            <p className="p-sub" style={{margin:'8px 0 0'}}>{pace.tone==='fast'?`Vas gastando más rápido que el tiempo${pace.projected!==null?`: a este ritmo terminás en ${money(pace.projected)}`:''}.`
              :pace.tone==='slow'?`Vas gastando más lento que lo previsto: te quedan ${money(pace.left||0)} del presupuesto.`
              :'Vas al ritmo del presupuesto.'}</p>
          </>:<>
            <div className="p-sub">Gastado en el evento: {money(m.totalAdSpend)}</div>
            <p className="p-sub" style={{margin:'8px 0 0'}}>Sin presupuesto cargado. {canManage?'Cargalo en «Meta y presupuesto» para ver si vas rápido o lento.':'Lo carga quien puede editar Ventas.'}</p>
          </>}
          <p className="p-ev-dim" style={{margin:'8px 0 0'}}>Las plataformas informan el gasto con demora. {adsFresh?`Publicidad: ${adsFresh.toLowerCase()}.`:'Sin publicidad conectada.'}</p>
        </div>

        {clock.elapsedHours<1?<div className="p-ev-alert"><div><b>Stock</b><p>Esperamos la primera hora del evento para calcular cuánto vendés de cada producto.</p></div></div>
          :risks.length?<div className="p-ev-alert p-ev-alertRed"><div>
            <b>{risks[0].out?`${risks[0].name} se quedó sin stock`:`${risks[0].name} se agota ${whenLabel(risks[0].at,now)}`}</b>
            <p>{risks[0].out?'Se estaba vendiendo en el evento. Reponé o pausá la publicidad de ese producto.':`Te quedan ${nf.format(risks[0].stock||0)} unidades y vendés unas ${times(risks[0].rate/24)} por hora. Reponé o bajá la publicidad de ese producto.`}</p>
            {risks.length>1&&<ul>{risks.slice(1,4).map(risk=><li key={`${risk.name}-${risk.sku}`}>{risk.name}: {risk.out?'sin stock':`se agota ${whenLabel(risk.at,now)}`}</li>)}{risks.length>4&&<li>Y {risks.length-4} más.</li>}</ul>}
          </div></div>
          :data.stock.length?<div className="p-ev-alert p-ev-alertGreen"><div><b>Stock: todo bien</b><p>Ningún producto que se vende en el evento se agota antes de que termine, al ritmo de ahora.</p></div></div>
          :<div className="p-ev-alert"><div><b>Falta el dato de stock</b><p>Los productos que se venden en el evento no tienen stock cargado en la tienda, así que no podemos avisarte si se agotan.</p></div></div>}

        {advice==='wait'&&<div className="p-ev-alert"><div><b>Publicidad: todavía es pronto</b><p>Esperamos 6 horas de evento y 10 ventas para decirte si rinde y si conviene subir el presupuesto.</p></div></div>}
        {advice==='good-fast'&&<div className="p-ev-alert p-ev-alertGreen"><div><b>La publicidad rinde, pero vas rápido con el presupuesto</b><p>En el evento cada $ 1 en anuncios trajo $ {times(ads.roas!)} en ventas. A este ritmo el presupuesto se termina antes que el evento: decidí si lo subís o si frenás un poco.</p></div></div>}
        {advice==='raise'&&<div className="p-ev-alert p-ev-alertGreen"><div><b>La publicidad rinde: podés subir el presupuesto</b><p>En el evento cada $ 1 en anuncios trajo $ {times(ads.roas!)} en ventas. Con más de $ {times(ads.breakEven!)} ganás plata.</p></div></div>}
        {advice==='tight'&&<div className="p-ev-alert p-ev-alertAmber"><div><b>La publicidad está justa</b><p>Rinde {ratio(ads.roas!)} y necesitás {ratio(ads.breakEven!)}. Todavía no subas el presupuesto.</p></div></div>}
        {advice==='bad'&&<div className="p-ev-alert p-ev-alertRed"><div><b>La publicidad está perdiendo plata</b><p>Rinde {ratio(ads.roas!)} y necesitás {ratio(ads.breakEven!)} para no perder. Revisá las campañas que menos venden.</p></div></div>}
      </div>
    </div>

    <div className="p-ev-split">
      <TopProducts products={data.products} money={money}/>
      <div className="p-card">
        <h3>Hoy contra un día normal</h3>
        <div className="p-sub">Lo que va del día, hasta esta hora.</div>
        {(()=>{const {sales,normal}=daySoFar(hours,day===clock.today?clock.hour:null,clock.minute);
          return <div style={{marginTop:10}}>
            <div className="p-kv"><span>Ventas del día</span><b>{money(sales)}</b></div>
            <div className="p-kv"><span>Un día normal a esta altura</span><b>{money(normal)}</b></div>
            <div className="p-kv" style={{borderBottom:0}}><span>Diferencia</span><b className={normal<=0?'p-sub':sales>=normal?'p-ev-green':'p-ev-amber'}>{normal>0?`${times(sales/normal)} veces lo normal`:forecast.withHistory?'Un día normal todavía no vendió':'Sin días normales para comparar'}</b></div>
          </div>;})()}
      </div>
    </div>

    <div className="p-note" style={{marginTop:16,marginBottom:0}}>
      Los números están tan al día como la última sincronización con tus tiendas y con las plataformas de publicidad. La pantalla se actualiza sola cada minuto mientras la tenés abierta.
      <HowItWorks live/>
    </div>
  </div>;
}

function ResultValue({row,money}:{row:EventRow;money:Money}) {
  if(row.kind==='money')return <>{money(row.event)}</>;
  if(row.kind==='count')return <>{nf.format(Math.round(row.event))}</>;
  return <>{`${row.event.toFixed(1).replace('.',',')}%`}</>;
}
function ChangeChip({row}:{row:EventRow}) {
  if(row.change===null)return <span className="p-sub">—</span>;
  const label=row.kind==='percent'?pointsText(row.change):`${row.change>0?'+':''}${Math.round(row.change)}%`;
  const tone=Math.abs(row.change)<1?'p-n':row.neutral?'p-n':row.change>0?'p-g':'p-r';
  return <span className={`p-chip ${tone}`}>{label}</span>;
}

// Resumen de un evento que ya terminó. Primero la respuesta (verdict) y la meta; después la comparación contra
// días normales (comparison) y el detalle: edición anterior, ventas por hora, lo más vendido y la edición anterior.
export function EventWrapUp({event,events,money,verdict,comparison}:{event:LiveEvent;events:LiveEvent[];money:Money;verdict:ReactNode;comparison:ReactNode}) {
  const {data,metrics,error,now,reload}=useEventData(event,false);
  const days=useMemo(()=>daysBetween(event.start,event.end),[event.start,event.end]);
  const [day,setDay]=useState(days[0]);
  const previous=useMemo(()=>previousEdition(events,event),[events,event]);
  const [before,setBefore]=useState<{metrics:Metrics;historyFrom:string|null}|null|'error'>(null);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!previous)return;
    let cancelled=false;
    metricsFor(previous.start,previous.end).then(result=>{if(!cancelled)setBefore(result||'error');});
    return ()=>{cancelled=true;};
  },[previous,attempt]);
  const curve=useMemo(()=>data?reliableCurve(normalCurve(data.normalSlots,data.normalDays)):null,[data]);
  if(error&&!data)return <>{verdict}{comparison}<RetryNotice title="No pudimos cargar el detalle del evento" onRetry={()=>{setBefore(null);setAttempt(value=>value+1);void reload();}}/></>;
  if(!data||!metrics||!curve)return <>{verdict}{comparison}<div className="p-card p-loading" aria-busy="true" style={{marginBottom:16}}><span className="p-sub">Armando el detalle del evento…</span></div></>;
  const m=metrics.metrics;
  const editions=previous&&before&&before!=='error'?compareEditions({current:m,previous:before.metrics,currentDays:rangeDays(event.start,event.end),previousDays:rangeDays(previous.start,previous.end),previousName:previous.name,money}):null;
  const previousHidden=previous&&before&&before!=='error'&&before.historyFrom&&before.historyFrom>previous.start;
  const verdictTone=editions?{good:'p-tone-g',warn:'p-warning',bad:'p-tone-r',neutral:''}[editions.verdict.tone]:'';
  const pace=adPace({spent:m.totalAdSpend,budget:event.budget,elapsedHours:1,totalHours:1});
  return <div>
    {verdict}
    {(event.goal||event.budget)&&<div className="p-ev-minis" style={{marginTop:0,marginBottom:16}}>
      {event.goal&&<div className="p-ev-mini"><small>Meta de ventas</small><b className={m.revenue>=event.goal?'p-ev-green':'p-ev-amber'}>{pct(m.revenue/event.goal)}</b><span>{money(m.revenue)} de {money(event.goal)} · {m.revenue>=event.goal?'llegaste':`faltaron ${money(event.goal-m.revenue)}`}</span></div>}
      {event.budget&&<div className="p-ev-mini"><small>Presupuesto de publicidad</small><b className={(pace.spentShare||0)>1.05?'p-ev-red':''}>{pct(pace.spentShare||0)}</b><span>{money(m.totalAdSpend)} de {money(event.budget)}</span></div>}
    </div>}
    {comparison}
    {editions&&<div className="p-card" style={{marginBottom:16}}>
      <div className="p-cardHead"><div><span className="p-eyebrowS">CONTRA LA EDICIÓN ANTERIOR</span><h3>{previous!.name}</h3>{editions.scaled&&<span className="p-sub">Duraron distinto: comparamos el promedio por día llevado a {rangeDays(event.start,event.end)} días.</span>}</div></div>
      <div className={`p-card p-kpi p-eventVerdict ${verdictTone}`} style={{marginTop:10}}><small>{event.name} contra {previous!.name}</small><b>{editions.verdict.title}</b><span className="p-sub">{editions.verdict.text}</span></div>
      <CardTable style={{marginTop:12}}><table>
        <thead><tr><th>Métrica</th><th className="p-r">{event.name}</th><th className="p-r">{previous!.name}</th><th className="p-r">Diferencia</th></tr></thead>
        <tbody>{editions.rows.map(row=><tr key={row.key}><td>{row.label}</td><td className="p-r p-mono"><ResultValue row={row} money={money}/></td><td className="p-r p-mono"><ResultValue row={{...row,event:row.normal}} money={money}/></td><td className="p-r"><ChangeChip row={row}/></td></tr>)}</tbody>
      </table></CardTable>
      <p className="p-sub" style={{marginTop:10}}>Los montos no están ajustados por inflación: con precios más altos, más pesos no siempre son más ventas. Mirá también las órdenes.{previousHidden?' Tu plan no muestra todas las fechas de la edición anterior: la comparación puede quedar corta.':''}</p>
    </div>}
    {previous&&before==='error'&&<RetryNotice title={`No pudimos cargar ${previous.name}`} onRetry={()=>{setBefore(null);setAttempt(value=>value+1);}}/>}
    {!previous&&<p className="p-sub" style={{marginBottom:12}}>{`Si también cargás «${event.name.replace(/(19|20)\d{2}/,'').trim()||event.name} ${Number(event.start.slice(0,4))-1}», acá ves cuál de los dos te dejó más.`}</p>}
    <div className="p-ev-split" style={{marginTop:0}}>
      <div className="p-card">
        <h3>Ventas por hora</h3>
        <div className="p-sub">{curve.sample>=MIN_NORMAL_ORDERS?'Barras: el día del evento. Línea punteada: un día normal del mismo día de la semana.':'Lo que vendiste en cada hora del evento.'}</div>
        <DayTabs days={days} value={day} onChange={setDay} today={argentinaClock(now).day}/>
        <HourChart hours={dayHours(data.eventSlots,day,curve)} currentHour={null} money={money}/>
        {curve.sample<MIN_NORMAL_ORDERS&&<NoNormalDays sample={curve.sample} historyFrom={data.historyFrom} live={false}/>}
      </div>
      <TopProducts products={data.products} money={money} finished/>
    </div>
  </div>;
}

// Evento que todavía no empezó: cuánto falta y lo que ya está cargado.
export function EventUpcoming({event,money,canManage,onEdit}:{event:LiveEvent;money:Money;canManage:boolean;onEdit:()=>void}) {
  const [now]=useState(()=>Date.now());
  const clock=eventClock(event.start,event.end,now);
  const when=clock.startsInDays===0?'Empieza hoy a las 0 h':clock.startsInDays===1?'Empieza mañana':`Empieza en ${clock.startsInDays} días`;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-ev-row"><span className="p-ev-dot p-ev-soon"><i/>PRÓXIMO</span><h3 className="p-ev-title">{event.name}</h3><span className="p-ev-spacer"/>{canManage&&<button type="button" className="p-btn p-small" onClick={onEdit}><Pencil className="p-i" aria-hidden="true"/>Meta y presupuesto</button>}</div>
    <p className="p-sub" style={{margin:'10px 0 0'}}>{when}. Cuando arranque, esta pantalla se prende sola: ventas por hora, meta, stock y publicidad, actualizados cada minuto.</p>
    <div className="p-ev-minis">
      <div className="p-ev-mini"><small>Meta de ventas</small><b>{event.goal?money(event.goal):'Sin meta'}</b><span>{event.goal?`Unos ${money(event.goal/clock.days)} por día`:'Opcional'}</span></div>
      <div className="p-ev-mini"><small>Presupuesto de publicidad</small><b>{event.budget?money(event.budget):'Sin presupuesto'}</b><span>{event.budget?`Unos ${money(event.budget/clock.days)} por día`:'Opcional'}</span></div>
      <div className="p-ev-mini"><small>Duración</small><b>{clock.days} {clock.days===1?'día':'días'}</b><span>De 0 a 24 h, hora de Argentina</span></div>
    </div>
  </div>;
}
