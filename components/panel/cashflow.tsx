'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { goalChips, goalPaths, NO_BREAK_EVEN_TEXT, noBreakEvenReason, ordersPerDayText, simulate, weeklySchedule, type ScheduleRule } from '../../lib/cashflow';
import { cashflowView, type CashflowData } from './use-cashflow';
import CashAccounts from './cash-accounts';
import { importOutflows, type ImportRecord } from '../../lib/imports';
import { plannedOutflows, type PlannedPayment } from '../../lib/planned-payments';
import '../../app/panel/area-cashflow.css';
import MercadoPagoReceivableRows from './mercado-pago-receivables';
import CardTable from './card-table';

const monthLabel=new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric',timeZone:'UTC'});
const dayLabel=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'});
const shortDate=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'numeric',timeZone:'UTC'});
const weekdayDate=new Intl.DateTimeFormat('es-AR',{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'});
const percent=(value:number)=>`${(value*100).toFixed(1).replace('.',',')}%`;
const dec=(value:number,digits=1)=>value.toFixed(digits).replace('.',',');
const per100=(share:number)=>`${share<0?'−':''}$${dec(Math.abs(share)*100)}`;
const pesos=(value:number)=>`$ ${Math.round(value).toLocaleString('es-AR')}`;
const asDate=(date:string)=>new Date(`${date}T00:00:00Z`);
const daysText=(days:number)=>days===1?'1 día':`${days} días`;
const leftText=(days:number)=>days<=0?'Es el último día del mes':days===1?'Falta 1 día':`Faltan ${days} días`;
const BALANCE_KEY='rentia-cash-balance';
const ADS_STEPS=[-0.5,-0.25,0,0.25,0.5,1];
const PRICE_STEPS=[-0.1,-0.05,0,0.05,0.1,0.15];
const signedPercent=(value:number)=>value===0?'Igual':`${value>0?'+':''}${Math.round(value*100)}%`;

// Marcas del eje Y: pasos redondos (1, 2 o 5 por potencia de 10) que incluyen el cero.
function niceTicks(min:number,max:number,count=4) {
  const low=Math.min(0,min),high=Math.max(0,max),range=high-low||1;
  const raw=range/count,power=10**Math.floor(Math.log10(raw)),step=[1,2,5,10].map(times=>times*power).find(value=>value>=raw)||10*power;
  const ticks:number[]=[];
  for(let value=Math.floor(low/step)*step;value<=Math.ceil(high/step)*step+step/2;value+=step)ticks.push(Math.round(value));
  return ticks;
}

// Ganancia del mes acumulada día por día: línea llena lo que pasó, punteada lo que viene.
function ProfitChart({actual,projected,totalDays,monthName,money}:{actual:number[];projected:number[];totalDays:number;monthName:string;money:(value:number)=>string}) {
  const [hover,setHover]=useState<number|null>(null);
  // Se dibuja al ancho real (como RpChart): con un ancho fijo escalado, en el celular las letras quedaban de 5 px.
  const box=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(0);
  useEffect(()=>{
    const element=box.current;if(!element)return;
    const observer=new ResizeObserver(entries=>setWidth(Math.round(entries[0].contentRect.width)));
    observer.observe(element);setWidth(element.clientWidth);
    return()=>observer.disconnect();
  },[]);
  const all=[...actual,...projected];
  const elapsed=actual.length,close=all[all.length-1]??0;
  const ticks=niceTicks(Math.min(...all),Math.max(...all));
  const min=ticks[0],max=ticks[ticks.length-1];
  const W=Math.max(300,width||700),H=240,P={l:W<520?78:96,r:14,t:16,b:28};
  const x=(day:number)=>P.l+((day-1)/(Math.max(1,totalDays-1)))*(W-P.l-P.r);
  const y=(value:number)=>P.t+(1-(value-min)/((max-min)||1))*(H-P.t-P.b);
  const path=(values:number[],startDay:number)=>values.map((value,index)=>`${index?'L':'M'}${x(startDay+index).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  const slot=(W-P.l-P.r)/totalDays;
  // El cartel no se sale por los costados (los últimos días del mes quedaban cortados).
  const tipLeft=(day:number)=>Math.min(W-100,Math.max(100,x(day)));
  // Lo que viene: amarillo si cierra en positivo, rojo si cierra en pérdida.
  const ahead=close<0?'#ff6678':'#f5c451';
  // El cartel del cierre va del lado contrario a la línea que llega: abajo si baja, arriba si sube (si entra).
  const falling=projected.length>0&&close<(actual[elapsed-1]??close);
  const closeLabelShift=falling?(y(close)+18<=H-P.b+8?18:-10):(y(close)-10>=P.t+12?-10:18);
  return <div className="p-cf-chartWrap" ref={box}>
    <svg className="p-cf-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Ganancia de ${monthName}, día por día`} onMouseLeave={()=>setHover(null)}>
      {ticks.map(tick=><g key={tick}>
        <line x1={P.l} x2={W-P.r} y1={y(tick)} y2={y(tick)} stroke={tick===0?'#3a5268':'#16283a'} strokeWidth={tick===0?1.5:1}/>
        <text x={P.l-8} y={y(tick)+4} textAnchor="end" fill="#7890a5" fontSize="11">{money(tick)}</text>
      </g>)}
      {actual.length>0&&<path d={path(actual,1)} fill="none" stroke="#21d4c2" strokeWidth="3" strokeLinejoin="round"/>}
      {projected.length>0&&<path d={`M${x(elapsed)},${y(actual[elapsed-1]??0)} ${path(projected,elapsed+1).replace(/^M/,'L')}`} fill="none" stroke={ahead} strokeWidth="2.5" strokeDasharray="7 6"/>}
      <line x1={x(elapsed)} x2={x(elapsed)} y1={P.t} y2={H-P.b} stroke="#264560" strokeDasharray="3 5"/>
      <text x={x(elapsed)} y={H-8} textAnchor="middle" fill="#9bb0c1" fontSize="11">Hoy ({elapsed})</text>
      {elapsed>3&&<text x={x(1)} y={H-8} textAnchor="middle" fill="#7890a5" fontSize="11">1</text>}
      {totalDays-elapsed>3&&<text x={x(totalDays)} y={H-8} textAnchor="middle" fill="#7890a5" fontSize="11">{totalDays}</text>}
      <circle cx={x(totalDays)} cy={y(close)} r="4.5" fill={projected.length?ahead:close<0?'#ff6678':'#21d4c2'}/>
      <text x={x(totalDays)-8} y={y(close)+closeLabelShift} textAnchor="end" fill={projected.length?ahead:close<0?'#ff6678':'#21d4c2'} fontSize="12" fontWeight="700" stroke="#0b1828" strokeWidth="5" strokeLinejoin="round" paintOrder="stroke">Cierre: {money(close)}</text>
      {hover!==null&&<circle cx={x(hover)} cy={y(all[hover-1])} r="5" fill={hover<=elapsed?'#21d4c2':ahead} stroke="#07111f" strokeWidth="2"/>}
      {all.map((_,index)=><rect key={index} x={x(index+1)-slot/2} y={P.t} width={slot} height={H-P.t-P.b} fill="transparent" onMouseEnter={()=>setHover(index+1)}/>)}
    </svg>
    {hover!==null&&<div className="p-cf-tip" style={{left:tipLeft(hover),top:y(all[hover-1])}}>
      <b>{hover} de {monthName}{hover>elapsed?' · proyectado':''}</b>
      Ganancia del mes: <span className={all[hover-1]<0?'p-neg':'p-pos'}>{money(all[hover-1])}</span>
    </div>}
  </div>;
}

// Opciones rápidas más un porcentaje a elección ("Otro %"), dentro de un rango razonable.
function PercentPicker({label,steps,value,onChange,min,max,disabled=false,hint}:{label:string;steps:number[];value:number;onChange:(value:number)=>void;min:number;max:number;disabled?:boolean;hint?:string}) {
  const preset=steps.includes(value);
  const [custom,setCustom]=useState(preset?'':String(Math.round(value*100)));
  const [editing,setEditing]=useState(!preset);
  const [error,setError]=useState('');
  const apply=(text:string)=>{
    const clean=text.replace(/[^0-9,.-]/g,'').replace(/(?!^)-/g,'');
    setCustom(clean);
    if(!clean||clean==='-'){setError('');return;}
    const number=Number(clean.replace(',','.'));
    if(!Number.isFinite(number)){setError('Escribí solo números.');return;}
    if(number<min||number>max){setError(`Entre ${min}% y +${max}%.`);return;}
    setError('');onChange(number/100);
  };
  return <div className="p-simRow"><span>{label}</span>
    <div className="p-simChips" role="group" aria-label={label}>
      {steps.map(step=><button type="button" key={step} className={!editing&&value===step?'p-on':''} disabled={disabled} onClick={()=>{setEditing(false);setCustom('');setError('');onChange(step);}}>{signedPercent(step)}</button>)}
      {editing?<label className={`p-simCustom ${error?'p-bad':''}`}><input autoFocus value={custom} onChange={event=>apply(event.target.value)} inputMode="decimal" placeholder="0" disabled={disabled} aria-label={`${label}: porcentaje personalizado`} aria-invalid={Boolean(error)}/><span>%</span></label>
      :<button type="button" disabled={disabled} onClick={()=>setEditing(true)}>Otro %</button>}
    </div>
    {error?<small className="p-sub p-simError" role="alert">{error}</small>:hint?<small className="p-sub">{hint}</small>:editing?<small className="p-sub">Ej.: 30 para subir 30%, o -15 para bajar 15%.</small>:null}
  </div>;
}

function readBalance() {
  try { return window.localStorage.getItem(BALANCE_KEY)||''; } catch { return ''; }
}

type CashResult=ReturnType<typeof cashflowView>['result'];

// Objetivo de ganancia del mes: cuánto falta y dos caminos para llegar (vender más o que te quede más).
function GoalCard({r,money,monthName,today}:{r:CashResult;money:(value:number)=>string;monthName:string;today:string}) {
  const [text,setText]=useState('');
  // Solo dígitos: los puntos de miles se agregan solos al escribir.
  const target=Number(text.replace(/[^\d]/g,''))||0;
  const plan=useMemo(()=>goalPaths(r,target),[r,target]);
  const chips=useMemo(()=>goalChips(r.projectedProfit,r.fixed),[r.projectedProfit,r.fixed]);
  const onType=(value:string)=>{const digits=value.replace(/[^\d]/g,'').slice(0,12);setText(digits?Number(digits).toLocaleString('es-AR'):'');};
  const tomorrow=new Date(Date.parse(`${today}T00:00:00Z`)+24*60*60*1000).getUTCDate();
  const low=plan!==null&&plan.progress<0.6;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">OBJETIVO DEL MES</span><h3>¿Cuánto querés ganar en {monthName}?</h3><span className="p-sub">{r.daysLeft>0?`Escribí un número en pesos y te mostramos qué tendría que pasar en ${r.daysLeft===1?'el día que queda':`los ${r.daysLeft} días que quedan`}.`:'Hoy es el último día del mes: escribí un número para ver qué tan cerca quedás.'}</span></div></div>
    <div className="p-cf-goalTop">
      <label className="p-cf-goalField"><b>$</b><input inputMode="numeric" value={text} onChange={event=>onType(event.target.value)} placeholder={chips[0]?chips[0].toLocaleString('es-AR'):'0'} aria-label={`Ganancia que querés lograr en ${monthName}, en pesos`}/></label>
      <div className="p-simChips" role="group" aria-label="Montos sugeridos">{chips.map(chip=><button type="button" key={chip} className={target===chip?'p-on':''} onClick={()=>setText(chip.toLocaleString('es-AR'))}>{pesos(chip)}</button>)}</div>
    </div>
    {plan&&<div className="p-cf-progress">
      <div className={`p-cf-progressBar ${low?'p-cf-low':''}`} role="progressbar" aria-valuenow={Math.round(plan.progress*100)} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${plan.progress*100}%`}}/></div>
      <div className="p-cf-progressLabels"><span>Hoy proyectás {money(plan.projected)} de {money(plan.target)} ({Math.round(plan.progress*100)}%)</span><span>{leftText(r.daysLeft)}</span></div>
    </div>}
    {plan?.reached&&<div className="p-cf-reached"><b>Al ritmo de hoy ya llegás.</b> Proyectamos {money(plan.projected)} de ganancia para {monthName}.</div>}
    {plan&&!plan.reached&&r.daysLeft>0&&<div className="p-cf-paths">
      <div className="p-cf-path">
        <h4>Camino 1 · Vender más</h4>
        {plan.sell?<>
          <p>Con el margen de hoy: de cada $100 que vendés te queda {per100(plan.marginNow||0)} después de publicidad.</p>
          <dl>
            <dt>Vender por día<small>hoy vendés {money(r.pace)}</small></dt><dd className="p-mono">{money(plan.sell.perDay)}</dd>
            {plan.sell.ordersPerDay!==null&&<><dt>Órdenes por día<small>{plan.ordersPerDayNow!==null?`hoy hacés unas ${dec(plan.ordersPerDayNow)} por día`:''}</small></dt><dd className="p-mono">{dec(plan.sell.ordersPerDay)}</dd></>}
            {plan.sell.ordersTotal!==null&&<><dt>Órdenes en total<small>{r.daysLeft===1?`el ${tomorrow} de ${monthName}`:`del ${tomorrow} al ${r.totalDays} de ${monthName}`}</small></dt><dd className="p-mono">{plan.sell.ordersTotal.toLocaleString('es-AR')}</dd></>}
          </dl>
          <div className={`p-cf-verdict ${plan.sell.timesToday>2?'p-cf-hard':'p-cf-mid'}`}>{plan.sell.timesToday>2?(plan.sell.thin?`Es ${dec(plan.sell.timesToday)} veces lo que vendés hoy. Con este margen, vender más casi no suma.`:`Es ${dec(plan.sell.timesToday)} veces lo que vendés hoy.`):`Es ${Math.max(1,Math.round((plan.sell.timesToday-1)*100))}% más de lo que vendés hoy.`}</div>
        </>:<>
          <p>Con el margen de hoy, después de publicidad cada venta deja $0 o menos: vender más no te acerca al objetivo.</p>
          <div className="p-cf-verdict p-cf-hard">Primero hay que mejorar lo que te queda de cada venta: mirá el camino 2.</div>
        </>}
      </div>
      <div className="p-cf-path">
        <h4>Camino 2 · Vender lo mismo y que te quede más</h4>
        {plan.keep?<>
          {plan.keep.marginNeeded<1?<p>Que de cada $100 te queden {per100(plan.keep.marginNeeded)} en vez de {per100(plan.marginNow||0)}.</p>:<p>{`Aunque te quedara todo lo que vendés, no alcanza: el objetivo pide más de lo que vas a vender en ${r.daysLeft===1?'el día que queda':`los ${r.daysLeft} días que quedan`}.`}</p>}
          {r.dailyAds>0&&!plan.keep.adsEnough?<dl>
            <dt>Publicidad por día<small>hoy gastás {money(r.dailyAds)}</small></dt><dd className="p-mono">{money(0)}</dd>
            <dt>Y además, que te quede más<small>subiendo precios o bajando costos</small></dt><dd className="p-mono">{money(plan.keep.cutPerDay-r.dailyAds)} por día</dd>
          </dl>:r.dailyAds>0?<dl>
            <dt>Publicidad por día<small>hoy gastás {money(r.dailyAds)}</small></dt><dd className="p-mono">{money(plan.keep.adsPerDay)}</dd>
            <dt>O sea, gastar menos<small>si vendés lo mismo</small></dt><dd className="p-mono">{money(plan.keep.cutPerDay)} por día</dd>
            <dt>Es bajar la publicidad<small>o subir precios / bajar costos por lo mismo</small></dt><dd className="p-mono">{Math.round((plan.keep.cutShare||0)*100)}%</dd>
          </dl>:<dl>
            <dt>Que te quede más por día<small>subiendo precios o bajando costos</small></dt><dd className="p-mono">{money(plan.keep.cutPerDay)} por día</dd>
          </dl>}
          <div className={`p-cf-verdict ${r.dailyAds>0&&!plan.keep.adsEnough?'p-cf-hard':plan.keep.cutShare!==null&&plan.keep.cutShare<=0.1?'p-cf-ok':'p-cf-mid'}`}>{r.dailyAds<=0?'No tenés publicidad para bajar: tendría que salir de precios o costos. Probalo en el simulador de abajo.':!plan.keep.adsEnough?'Ni sacando toda la publicidad llegás: también hay que subir precios o bajar costos.':plan.keep.cutShare!==null&&plan.keep.cutShare<=0.1?'Es el camino más alcanzable: un ajuste chico en publicidad o precios.':'Es un ajuste grande: probalo de a poco en el simulador de abajo.'}</div>
        </>:<p>Cuando haya ventas en los últimos 14 días vamos a poder calcularlo.</p>}
      </div>
    </div>}
  </div>;
}

// Lo que falta vender para cubrir los gastos fijos: en total hasta fin de mes y por día, aparte.
function OrdersNeeded({r,money}:{r:CashResult;money:(value:number)=>string}) {
  if(!r.remaining||r.remaining<=0||r.daysLeft<=0||!r.averageOrder||r.ordersNeeded===null||r.perDay===null||r.ordersPerDayNeeded===null)return null;
  const total=r.ordersNeeded,perDayOrders=r.ordersPerDayNeeded,reaches=r.pace>=r.perDay;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">PARA CUBRIR LOS GASTOS FIJOS</span><h3>Te falta vender {money(r.remaining)}</h3><span className="p-sub">Con un ticket promedio de {money(r.averageOrder)}.</span></div></div>
    <div className="p-cf-twoStats">
      <div className="p-cf-stat">
        <small>EN TOTAL, HASTA EL {r.totalDays}</small>
        <b className="p-mono">{total.toLocaleString('es-AR')} {total===1?'orden':'órdenes'}</b>
        <span>{money(r.remaining)} de acá a fin de mes</span>
        {total<=40&&<div className="p-cf-orders" aria-hidden="true">{Array.from({length:total},(_,index)=><i key={index}/>)}</div>}
      </div>
      <div className="p-cf-stat">
        <small>POR DÍA, DURANTE {daysText(r.daysLeft).toUpperCase()}</small>
        <b className="p-mono">{ordersPerDayText(perDayOrders)}</b>
        <span>{money(r.perDay)} por día ({dec(perDayOrders)} {dec(perDayOrders)==='1,0'?'orden':'órdenes'})</span>
        {r.ordersPerDayNow!==null&&<em>Hoy hacés unas {dec(r.ordersPerDayNow)} órdenes por día: {reaches?'a este ritmo llegás.':`te faltan unas ${dec(Math.max(0.1,perDayOrders-r.ordersPerDayNow))} más por día.`}</em>}
      </div>
    </div>
  </div>;
}

export default function Cashflow({data,error,rules,money,onNavigate,canManage=false,usdRate=null}:{data:CashflowData|null;error:boolean;rules:ScheduleRule[];money:(value:number)=>string;onNavigate:(section:string)=>void;canManage?:boolean;usdRate?:number|null}) {
  const [balanceText,setBalanceText]=useState(readBalance);
  // Con cuentas cargadas en Plata disponible, el saldo de hoy es su total; si no, el que se escribe a mano.
  const [accountsTotal,setAccountsTotal]=useState<number|null>(null);
  const onAccountsTotal=useCallback((total:number|null)=>setAccountsTotal(total),[]);
  // Pagos pendientes de importaciones: salen del calendario en su fecha.
  const [imports,setImports]=useState<ImportRecord[]>([]);
  useEffect(()=>{let cancelled=false;fetch('/api/imports',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(body=>{if(!cancelled&&body?.imports)setImports(body.imports);}).catch(()=>undefined);return ()=>{cancelled=true;};},[]);
  // Pagos anotados a mano (pedidos de stock desde Inventario): también salen del calendario en su fecha.
  const [planned,setPlanned]=useState<PlannedPayment[]>([]);
  useEffect(()=>{let cancelled=false;fetch('/api/cashflow/planned',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(body=>{if(!cancelled&&body?.payments)setPlanned(body.payments);}).catch(()=>undefined);return ()=>{cancelled=true;};},[]);
  const [removing,setRemoving]=useState<number|null>(null);
  const removePlanned=async(id:number)=>{setRemoving(id);try{const response=await fetch('/api/cashflow/planned',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({id})});if(response.ok)setPlanned(list=>list.filter(item=>item.id!==id));}catch{/* queda como estaba */}finally{setRemoving(null);}};
  const [adsChange,setAdsChange]=useState(0);
  const [priceChange,setPriceChange]=useState(0);
  const view=useMemo(()=>data?cashflowView(data,rules):null,[data,rules]);
  const manualBalance=balanceText.trim()?Number(balanceText.replace(/\./g,'').replace(',','.')):null;
  const balance=accountsTotal??manualBalance;
  const importPayments=useMemo(()=>data?importOutflows(imports,usdRate,data.today):[],[imports,usdRate,data]);
  const plannedPayments=useMemo(()=>data?plannedOutflows(planned,data.today):[],[planned,data]);
  // Misma cuenta que la proyección: mismo ritmo, mismo margen y la misma publicidad por día.
  const schedule=useMemo(()=>data&&view?weeklySchedule({today:data.today,receivables:data.receivables?{...data.receivables,pagoNube:[...data.receivables.pagoNube,...(data.receivables.mercadoPago?.days||[])]}:{pagoNube:[],mercadolibre:{amount:0}},rules,dailySales:view.result.pace,marginBeforeAds:view.result.marginBeforeAds,dailyAds:view.result.dailyAds,openingBalance:balance!==null&&Number.isFinite(balance)?balance:null,importPayments,plannedPayments,goodsRate:view.goodsRate,closeMonth:view.result.profitSoFar!==null?{month:data.month,profitSoFar:view.result.profitSoFar,fixed:view.result.fixed}:null}):[],[data,view,rules,balance,importPayments,plannedPayments]);
  const hasImports=schedule.some(week=>week.imports>0);
  const hasPlanned=schedule.some(week=>week.planned>0);
  const hasStockCovered=schedule.some(week=>Math.round(week.stockCovered)>0);
  const showProfit=schedule.some(week=>week.monthProfit!==null);
  const simulation=view?.simulation?simulate(view.simulation,adsChange,priceChange):null;
  const saveBalance=(value:string)=>{const clean=value.replace(/[^0-9.,-]/g,'');setBalanceText(clean);try{window.localStorage.setItem(BALANCE_KEY,clean);}catch{/* Solo es una comodidad de este navegador. */}};

  const month=data?.month||new Date().toISOString().slice(0,7);
  const name=monthLabel.format(asDate(`${month}-01`)),monthName=name.split(' ')[0];
  const receivables=data?.receivables;
  const pendingPagoNube=(receivables?.pagoNube||[]).reduce((sum,item)=>sum+item.amount,0);
  // Mercado Pago conectado: lo que libera desde mañana (sin las ventas de Mercado Libre).
  const pendingMercadoPago=receivables?.mercadoPago?.amount||0;
  return <>
    <div className="p-head"><div><div className="p-eyebrow">CASHFLOW · {name.toUpperCase()}</div><h1>¿Cómo vas a <em>terminar el mes?</em></h1><p>Cuánto tenés que vender para cubrir tus gastos fijos, qué plata está por entrar y cómo cerrarías {monthName} si seguís al ritmo de los últimos 14 días.</p></div></div>
    {error?<div className="p-empty" role="alert">No pudimos cargar el mes. Probá de nuevo en unos minutos.</div>
    :!view||!data?<div className="p-empty" role="status">Calculando tu mes…</div>
    :(()=>{const r=view.result;const progress=r.breakEven?Math.min(100,view.revenue/r.breakEven*100):0;const noBreakEven=noBreakEvenReason(r);
      const close=r.projectedProfit,today=Number(data.today.slice(8,10));
      // Margen finito y todavía sin cubrir los gastos fijos: cartel amarillo "Llegás justo".
      const justo=r.thin&&r.status==='en-camino';
      const dailyNet=r.dailyNet??0;
      const paceLine=dailyNet<0?`${(r.profitSoFar||0)>0?'Lo que ganaste hasta hoy te sostiene, pero al':'Al'} ritmo de los últimos 14 días cada día perdés unos ${money(-dailyNet)}.`:dailyNet>0?`Al ritmo de los últimos 14 días cada día sumás unos ${money(dailyNet)}.`:'';
      const coverDay=r.breakEvenDay?dayLabel.format(asDate(r.breakEvenDay)):'fin de mes';
      const heroSub=r.status==='cubierto'?`${(r.leftPerDay||0)>0?'Desde acá, cada venta suma ganancia.':'Pero al ritmo de los últimos 14 días la publicidad se lleva más de lo que dejan las ventas.'}${close!==null?` Cerrás el mes con unos ${money(close)}.`:''}`
        :justo?`Cubrís los gastos fijos alrededor del ${coverDay}. ${paceLine}`
        :r.status==='en-camino'?`Al ritmo de los últimos 14 días cerrás ${monthName} con unos ${close!==null?money(close):'—'} de ganancia.`
        :`Al ritmo de los últimos 14 días cerrarías ${monthName} con unos ${close!==null?money(close):'—'}.${dailyNet<0?` Cada día perdés unos ${money(-dailyNet)}.`:''}`;
      const monthWeeks=schedule.filter(week=>week.profitChange!==null);
      const weeksLose=monthWeeks.length>0&&monthWeeks.every(week=>(week.profitChange||0)<0);
      return <>
      {r.fixed<=0&&<div className="p-notice p-warning" role="status"><div><b>Cargá tus gastos fijos</b><p>Alquiler, sueldos, herramientas, contador: con ellos calculamos cuánto necesitás vender para no perder plata. Si les ponés el día de pago, aparecen en el calendario.</p></div><button type="button" className="p-btn p-small p-primary" onClick={()=>onNavigate('configuracion')}>Cargar gastos fijos</button></div>}
      {view.incomplete&&<div className="p-note">Cálculo provisorio: hay órdenes de este mes con costos sin cargar. <button type="button" className="p-linkBtn" onClick={()=>onNavigate('calidad')}>Ver qué falta</button></div>}
      {(noBreakEven==='publicidad'||noBreakEven==='costos')&&<div className="p-notice p-warning" role="status"><div><b>Con el margen de hoy no hay punto de equilibrio</b><p>{NO_BREAK_EVEN_TEXT[noBreakEven]}</p></div><button type="button" className="p-btn p-small" onClick={()=>onNavigate(noBreakEven==='publicidad'?'publicidad':'costos')}>{noBreakEven==='publicidad'?'Ver publicidad':'Ver costos'}</button></div>}
      {r.breakEven!==null&&<div className={`p-card p-reveal p-cashHero ${justo?'p-cf-justo':`p-${r.status}`}`}>
        <span className="p-eyebrowS">PUNTO DE EQUILIBRIO</span>
        <div className="p-cf-heroTitle"><h2>{r.status==='cubierto'?`¡Ya cubriste los gastos fijos de ${monthName}!`:justo?`Llegás justo: cerrás ${monthName} con unos ${money(close||0)}`:r.status==='en-camino'?`Vas bien: los cubrís alrededor del ${coverDay}`:`A este ritmo, a fin de mes te faltaría vender ${money(r.shortfall)}`}</h2>{r.thin&&<span className="p-chip p-a">Margen finito</span>}</div>
        <p className="p-sub">{heroSub}</p>
        <div className="p-cashBar" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${progress}%`}}/></div>
        <div className="p-cashBarLabels"><span>{Math.round(progress)}% cubierto{r.status!=='cubierto'?` · llevás ${money(view.revenue)} de ${money(r.breakEven)}`:''}</span><span>Día {r.elapsed} de {r.totalDays}</span></div>
        {r.thin&&r.margin!==null&&<div className="p-cf-thin"><i aria-hidden="true">!</i><div><b>Tu margen es muy finito: de cada $100 que vendés te quedan ${dec(r.margin*100)}.</b><p>{r.profitIfAdsUp1!==null&&r.daysLeft>0?`Si desde hoy la publicidad se lleva $1 más de cada $100 que vendés, ${r.profitIfAdsUp1<0?`cerrás ${monthName} en pérdida (${money(r.profitIfAdsUp1)}).`:`tu cierre baja a ${money(r.profitIfAdsUp1)}.`} `:''}Antes de invertir más, mirá el ROAS de tus campañas.</p></div></div>}
      </div>}
      <div className="p-grid p-g4" style={{marginBottom:16}}>
        <div className="p-card p-kpi p-reveal"><small><span className="p-kpiLabel">Punto de equilibrio</span></small><b className="p-mono">{r.breakEven!==null?money(r.breakEven):'—'}</b><span className="p-sub">{noBreakEven==='publicidad'||noBreakEven==='costos'?'No existe con el margen de hoy':noBreakEven==='sin-ritmo'?'Sin ventas en los últimos 14 días':noBreakEven==='sin-gastos-fijos'?'Cargá tus gastos fijos':'Facturación necesaria en el mes'}</span></div>
        <div className={`p-card p-kpi p-reveal ${r.remaining?'p-tone-a':''}`} style={{'--i':1} as React.CSSProperties}><small><span className="p-kpiLabel">Te falta vender</span></small><b className="p-mono">{r.remaining!==null?money(r.remaining):'—'}</b><span className="p-sub">{r.remaining&&r.ordersNeeded?`Unas ${r.ordersNeeded.toLocaleString('es-AR')} ${r.ordersNeeded===1?'orden':'órdenes'} más en total`:r.perDay!==null&&r.remaining?`${money(r.perDay)} por día`:r.status==='cubierto'?'Ya lo superaste':noBreakEven==='publicidad'?'La publicidad se lleva más de lo que dejan las ventas':noBreakEven==='costos'?'Las ventas no cubren sus costos':noBreakEven?NO_BREAK_EVEN_TEXT[noBreakEven]:'Sin datos suficientes'}</span></div>
        <div className="p-card p-kpi p-reveal" style={{'--i':2} as React.CSSProperties}><small><span className="p-kpiLabel">Facturación proyectada</span></small><b className="p-mono">{money(r.projectedRevenue)}</b><span className="p-sub">Al ritmo de {money(r.pace)} por día</span></div>
        <div className={`p-card p-kpi p-reveal ${close!==null&&close<0?'p-tone-r':r.thin?'p-tone-a':'p-hero'}`} style={{'--i':3} as React.CSSProperties}><small><span className="p-kpiLabel">Ganancia proyectada</span></small><b className="p-mono">{close!==null?money(close):'—'}</b><span className="p-sub">Después de publicidad y gastos fijos</span></div>
      </div>
      <OrdersNeeded r={r} money={money}/>
      {view.profitPath&&close!==null&&r.profitSoFar!==null&&<div className="p-grid p-g2" style={{marginBottom:16}}>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">CÓMO SALE EL NÚMERO</span><h3>Tu ganancia de {monthName}, día por día</h3><span className="p-sub">Línea llena: lo que ganaste. Punteada: lo que viene si seguís igual.<span className="p-soloMouse"> Pasá el mouse por el gráfico.</span><span className="p-soloTouch"> Tocá el gráfico para ver cada día.</span></span></div></div>
          <ProfitChart actual={view.profitPath.actual} projected={view.profitPath.projected} totalDays={r.totalDays} monthName={monthName} money={money}/></div>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">LA CUENTA</span><h3>De dónde salen los {money(close)}</h3><span className="p-sub">Una sola cuenta para arriba, el calendario y el simulador.</span></div></div>
          <ul className="p-weekList p-cf-list p-cf-stack">
            <li><span>{r.profitSoFar>=0?'Ganaste':'Resultado'} del 1 al {today} de {monthName}</span><b className={`p-mono ${r.profitSoFar<0?'p-neg':'p-pos'}`}>{money(r.profitSoFar)}</b></li>
            <li><span>Lo que van a dejar las ventas de {r.daysLeft===1?'mañana':`los próximos ${r.daysLeft} días`}</span><small className="p-sub">después de productos, envíos y publicidad</small><b className={`p-mono ${(r.newContribution||0)<0?'p-neg':'p-pos'}`}>{(r.newContribution||0)>0?'+':''}{money(r.newContribution||0)}</b></li>
            <li><span>Gastos fijos que faltan pagar</span><small className="p-sub">{r.daysLeft} de {r.totalDays} días de {money(r.fixed)}</small><b className="p-mono p-neg">{money(-r.fixedLeft)}</b></li>
            <li><span><b>Cierre de {monthName}</b></span><b className={`p-mono ${close<0?'p-neg':''}`} style={{color:close<0?undefined:'var(--amber)'}}>{money(close)}</b></li>
          </ul>
          <p className="p-sub" style={{margin:'10px 0 0'}}>La publicidad de los días que faltan se cuenta como en los últimos 14 días: unos {money(r.dailyAds)} por día.</p>
        </div>
      </div>}
      <div className="p-card p-reveal" style={{marginBottom:16}}><div className="p-cardHead"><div><span className="p-eyebrowS">PLATA POR COBRAR</span><h3>Lo que está por entrar</h3><span className="p-sub">De ventas que ya hiciste, sin comisiones.</span></div></div>
        <ul className="p-weekList p-cf-list">
          {(receivables?.pagoNube||[]).slice(0,5).map(item=><li key={item.date}><span>Pago Nube · {weekdayDate.format(asDate(item.date))}</span><small className="p-sub">{item.orders} {item.orders===1?'venta':'ventas'}</small><b className="p-mono">{money(item.amount)}</b></li>)}
          {(receivables?.pagoNube.length||0)>5&&<li><span className="p-sub">Y {receivables!.pagoNube.length-5} días más</span><b className="p-mono">{money(receivables!.pagoNube.slice(5).reduce((sum,item)=>sum+item.amount,0))}</b></li>}
          {receivables&&receivables.mercadolibre.orders>0&&<li><span>Mercado Libre · al entregar</span><small className="p-sub">{receivables.mercadolibre.orders} en camino</small><b className="p-mono">{money(receivables.mercadolibre.amount)}</b></li>}
          <MercadoPagoReceivableRows receivables={receivables?.mercadoPago} money={money}/>
          {receivables&&(pendingPagoNube>0||receivables.mercadolibre.amount>0||pendingMercadoPago>0)?<li><span><b>Total por cobrar</b></span><b className="p-mono">{money(pendingPagoNube+receivables.mercadolibre.amount+pendingMercadoPago)}</b></li>:<li><span className="p-sub" style={{whiteSpace:'normal'}}>No hay cobros pendientes de Pago Nube ni ventas de Mercado Libre en camino.</span></li>}
        </ul>
        {receivables&&!receivables.payoutDays&&<p className="p-sub" style={{margin:'10px 0 0'}}>{(receivables.pagoNubeUnscheduled||0)>0?`${receivables.pagoNubeUnscheduled===1?'1 venta reciente con Pago Nube todavía no tiene':`${receivables.pagoNubeUnscheduled} ventas recientes con Pago Nube todavía no tienen`} fecha de cobro. `:''}Para estimar los cobros de Pago Nube, configurá el plazo de acreditación en <button type="button" className="p-linkBtn" onClick={()=>onNavigate('configuracion')}>Envíos y comisiones</button>.</p>}
        {receivables&&receivables.otherOrders>0&&<p className="p-sub" style={{margin:'10px 0 0'}}>{receivables.otherOrders} {receivables.otherOrders===1?'venta reciente se cobró':'ventas recientes se cobraron'} con otros medios (transferencia, efectivo u otros procesadores): no conocemos su fecha.</p>}
        {receivables&&!receivables.mercadoPago&&(receivables.mercadoPagoOrders||0)>0&&<p className="p-sub" style={{margin:'10px 0 0'}}>{receivables.mercadoPagoOrders===1?'1 venta reciente se cobró con Mercado Pago: la acredita Mercado Pago según tu plazo ahí, así que no la sumamos acá.':`${receivables.mercadoPagoOrders} ventas recientes se cobraron con Mercado Pago: las acredita Mercado Pago según tu plazo ahí, así que no las sumamos acá.`} <button type="button" className="p-linkBtn" onClick={()=>onNavigate('mercado-pago')}>Ver Mercado Pago</button></p>}
        {receivables?.mercadoPago&&<p className="p-sub" style={{margin:'10px 0 0'}}>Lo de Mercado Pago sale de tu cuenta de Mercado Pago (sin las ventas de Mercado Libre, que se cuentan al entregarse). <button type="button" className="p-linkBtn" onClick={()=>onNavigate('mercado-pago')}>Ver el detalle</button></p>}
      </div>
      <CashAccounts money={money} canManage={canManage} usdRate={usdRate} onTotal={onAccountsTotal}/>
      <div className="p-card p-reveal" style={{marginBottom:16}}>
        <div className="p-cardHead"><div><span className="p-eyebrowS">PRÓXIMAS SEMANAS</span><h3>Calendario de plata</h3><span className="p-sub">Entradas y salidas estimadas, semana por semana.{showProfit?` Las semanas que faltan de ${monthName} terminan en el mismo número de arriba.`:''}</span>{showProfit&&<><br/><span className="p-cf-same">Misma cuenta que arriba</span></>}</div>
          {accountsTotal!==null?<div className="p-balanceField"><span>Saldo de hoy · de tus cuentas</span><b className="p-mono">{money(accountsTotal)}</b></div>:<label className="p-balanceField"><span>Saldo de hoy · opcional</span><span className="p-input"><span>$</span><input value={balanceText} onChange={event=>saveBalance(event.target.value)} inputMode="decimal" placeholder="0" aria-label="Saldo disponible hoy"/></span></label>}</div>
        <CardTable><table className="p-cashTable">
          <thead><tr><th>Semana</th><th className="p-r">Cobros</th><th className="p-r" title="Lo que te dejan las ventas nuevas al ritmo actual, después de sus costos (no la facturación)">Margen de ventas nuevas</th><th className="p-r">Gastos fijos</th><th className="p-r">Publicidad</th>{hasImports&&<th className="p-r">Importaciones</th>}{hasPlanned&&<th className="p-r" title="Pagos que anotaste, como un pedido de stock desde Inventario">Pagos anotados</th>}<th className="p-r">Neto</th>{balance!==null&&<th className="p-r">Saldo</th>}{showProfit&&<th className="p-r" title={`Lo que llevás ganado en ${monthName} al final de cada semana`}>Ganancia del mes</th>}</tr></thead>
          <tbody>
            {showProfit&&r.profitSoFar!==null&&<tr className="p-cf-today">
              <td><b>Hasta hoy</b><br/><small className="p-sub">1/{Number(month.slice(5,7))} al {shortDate.format(asDate(data.today))}</small></td>
              <td className="p-r p-mono">—</td><td className="p-r p-mono">—</td><td className="p-r p-mono">—</td><td className="p-r p-mono">—</td>{hasImports&&<td className="p-r p-mono">—</td>}{hasPlanned&&<td className="p-r p-mono">—</td>}<td className="p-r p-mono">—</td>
              {balance!==null&&<td className={`p-r p-mono ${balance<0?'p-neg':''}`}><b>{money(balance)}</b></td>}
              <td className={`p-r p-mono ${r.profitSoFar<0?'p-neg':'p-pos'}`}><b>{money(r.profitSoFar)}</b></td>
            </tr>}
            {schedule.map(week=><tr key={week.start}>
            <td><b>{shortDate.format(asDate(week.start))} al {shortDate.format(asDate(week.end))}</b>{week.days!==7&&<small className="p-sub"> · {daysText(week.days)}</small>}{[...week.fixedItems,...week.importItems,...week.plannedItems].length>0&&<><br/><small className="p-sub">{[...week.fixedItems,...week.importItems,...week.plannedItems].map(item=>`${item.name} el ${shortDate.format(asDate(item.date))}`).join(' · ')}</small></>}</td>
            <td className="p-r p-mono">{money(week.collections)}</td>
            <td className={`p-r p-mono ${week.newSales+week.stockCovered<0?'p-neg':''}`}>{money(week.newSales+week.stockCovered)}{Math.round(week.stockCovered)>0&&<><br/><small className="p-sub" title="Mercadería que ya pagaste en un pedido anotado: no se descuenta otra vez">{`+${money(week.stockCovered)} ya pagado`}</small></>}</td>
            <td className={`p-r p-mono ${Math.round(week.fixed)>0?'p-neg':''}`}>{Math.round(week.fixed)>0?`−${money(week.fixed)}`:money(0)}</td>
            <td className={`p-r p-mono ${Math.round(week.ads)>0?'p-neg':''}`}>{Math.round(week.ads)>0?`−${money(week.ads)}`:money(0)}</td>
            {hasImports&&<td className={`p-r p-mono ${week.imports?'p-neg':''}`}>{week.imports?`−${money(week.imports)}`:money(0)}</td>}
            {hasPlanned&&<td className={`p-r p-mono ${week.planned?'p-neg':''}`}>{week.planned?`−${money(week.planned)}`:money(0)}</td>}
            <td className={`p-r p-mono ${week.net<0?'p-neg':'p-pos'}`}>{money(week.net)}</td>
            {balance!==null&&<td className={`p-r p-mono ${(week.balance||0)<0?'p-neg':''}`}><b>{money(week.balance||0)}</b></td>}
            {showProfit&&<td className={`p-r p-mono ${week.monthProfit!==null&&week.monthProfit<0?'p-neg':''}`}>{week.monthProfit===null?'—':<b style={{color:week.end===`${month}-${String(r.totalDays).padStart(2,'0')}`&&week.monthProfit>=0?'var(--amber)':undefined}}>{money(week.monthProfit)}</b>}</td>}
          </tr>)}</tbody>
        </table></CardTable>
        <p className="p-sub" style={{margin:'10px 0 0'}}>{weeksLose?`Las semanas que faltan restan porque al ritmo de hoy la publicidad y los gastos fijos se llevan más de lo que dejan las ventas.${close!==null&&close>=0?' Lo ganado en la primera parte del mes alcanza para cerrar en positivo.':''} `:''}Margen de ventas nuevas: lo que te dejan las ventas al ritmo actual, suponiendo que reponés la mercadería que vendés. Los gastos sin día de pago se reparten parejo en el mes.{showProfit?' La ganancia del mes cuenta los gastos fijos día por día, aunque se paguen en otra fecha, y no suma los cobros de ventas que ya hiciste (ya están en lo ganado).':''}{hasImports?' Los pagos pendientes de importaciones salen en su fecha (los vencidos, en la primera semana).':''}{hasPlanned?' Los pagos anotados también salen en su fecha (los vencidos, en la primera semana).':''}{hasStockCovered?' Un pedido de stock anotado es la reposición de esa mercadería: mientras se vende, no la descontamos otra vez del margen de ventas nuevas (lo marcamos como «ya pagado»).':''}{accountsTotal===null?' El saldo escrito a mano queda guardado solo en este navegador.':''}</p>
        {planned.length>0&&<div className="p-cf-planned">
          <b>Pagos anotados</b><span className="p-sub">Los anotaste desde Inventario. Cuando los pagues, quitalos de acá.</span>
          <ul className="p-weekList p-cf-plannedList">{[...planned].sort((a,b)=>a.date.localeCompare(b.date)).map(item=><li key={item.id}><span>{item.name}</span><small className="p-sub">{item.date<data.today?`venció el ${shortDate.format(asDate(item.date))}`:item.date===data.today?'hoy':`el ${weekdayDate.format(asDate(item.date))}`}</small><b className="p-mono">{money(item.amount)}</b>{canManage&&<button type="button" className="p-linkBtn" disabled={removing===item.id} onClick={()=>removePlanned(item.id)}>Quitar</button>}</li>)}</ul>
        </div>}
      </div>
      {r.profitSoFar!==null&&r.projectedProfit!==null&&<GoalCard r={r} money={money} monthName={monthName} today={data.today}/>}
      <div className="p-grid p-g2" style={{marginBottom:16}}>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">SIMULADOR</span><h3>¿Qué pasa si…?</h3><span className="p-sub">Probá cambios y mirá cómo cerraría {monthName}.</span></div></div>
          {simulation?<>
            <PercentPicker label="Inversión en publicidad" steps={ADS_STEPS} value={adsChange} onChange={setAdsChange} min={-100} max={500} disabled={!view.simulation?.ads} hint={!view.simulation?.ads?'Sin publicidad en los últimos 14 días.':undefined}/>
            <PercentPicker label="Precios" steps={PRICE_STEPS} value={priceChange} onChange={setPriceChange} min={-90} max={300}/>
            <ul className="p-weekList p-cf-list" style={{marginTop:12}}>
              <li><span>Facturación del mes</span><small className="p-sub">{money(simulation.current.revenue)} →</small><b className="p-mono">{money(simulation.scenario.revenue)}</b></li>
              <li><span>Ganancia del mes</span><small className="p-sub">{money(simulation.current.profit)} →</small><b className={`p-mono ${simulation.scenario.profit<0?'p-neg':'p-pos'}`}>{money(simulation.scenario.profit)}</b></li>
              {simulation.scenario.breakEven!==null&&<li><span>Punto de equilibrio</span><small className="p-sub">{simulation.current.breakEven!==null?`${money(simulation.current.breakEven)} →`:''}</small><b className="p-mono">{money(simulation.scenario.breakEven)}</b></li>}
              <li><span><b>Diferencia de ganancia</b></span><b className={`p-mono ${simulation.deltaProfit<0?'p-neg':simulation.deltaProfit>0?'p-pos':''}`}>{simulation.deltaProfit>0?'+':''}{money(simulation.deltaProfit)}</b></li>
            </ul>
            <p className="p-sub" style={{margin:'10px 0 0'}}>{view.simulation!.ads?`Supone que la publicidad extra rinde como hoy (ROAS ${view.simulation!.roas.toFixed(2).replace('.',',')}x; en la práctica suele rendir algo menos) y que con otro precio vendés las mismas unidades.`:'Supone que con otro precio vendés las mismas unidades.'} {r.daysLeft>0?'Los cambios cuentan desde mañana: lo que ya vendiste queda como está.':'Hoy es el último día del mes: los cambios ya no mueven el cierre.'}</p>
          </>:<div className="p-empty">Cuando haya ventas este mes vas a poder simular escenarios.</div>}
        </div>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">CÓMO LO CALCULAMOS</span><h3>Tus números del mes</h3></div><button type="button" className="p-btn p-small" onClick={()=>onNavigate('configuracion')}>Editar gastos</button></div>
          <ul className="p-weekList p-cf-list">
            <li><span>Margen de contribución</span><small className="p-sub">del mes completo, con lo que falta proyectado</small><b className="p-mono">{r.margin!==null?percent(r.margin):'—'}</b></li>
            <li><span className="p-sub" style={{whiteSpace:'normal'}}>{r.margin!==null&&r.margin>0?`De cada $100 que vendés, te quedan $${dec(r.margin*100)} para pagar gastos fijos.`:'Lo que queda de cada venta después de productos, envíos, comisiones, impuestos y publicidad.'}</span></li>
            {r.fixedItems.length>1&&r.fixedItems.map(item=><li key={item.name}><span>{item.name}</span><b className="p-mono">{money(item.amount)}</b></li>)}
            <li><span>{r.fixedItems.length===1?`Gastos fijos del mes · ${r.fixedItems[0].name}`:<b>Gastos fijos del mes</b>}</span><b className="p-mono">{money(r.fixed)}</b></li>
            <li><span>Ganancia del 1 al {today} de {monthName}</span><b className={`p-mono ${(r.profitSoFar||0)<0?'p-neg':'p-pos'}`}>{r.profitSoFar!==null?money(r.profitSoFar):'—'}</b></li>
          </ul>
        </div>
      </div>
      <div className="p-note p-reveal">Las proyecciones suponen que seguís vendiendo y gastando en publicidad como en los últimos 14 días. No incluyen la facturación externa, porque no conocemos sus costos. Los cobros son estimados con el plazo de Pago Nube y el estado de envío de Mercado Libre.</div>
    </>;})()}
  </>;
}
