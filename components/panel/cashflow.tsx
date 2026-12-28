'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { goalChips, goalPaths, NO_BREAK_EVEN_TEXT, noBreakEvenReason, ordersPerDayText, simulate, weeklySchedule, type GoalBase, type ScheduleRule } from '../../lib/cashflow';
import { cashflowView, type CashflowData } from './use-cashflow';
import CashAccounts from './cash-accounts';
import PlannedPayments, { useCashPayments } from './cashflow-payments';
import RetryNotice from './retry-notice';
import '../../app/panel/area-cashflow.css';
import MercadoPagoReceivableRows from './mercado-pago-receivables';
import CardTable from './card-table';

const monthLabel=new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric',timeZone:'UTC'});
const dayLabel=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'});
const shortDate=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'numeric',timeZone:'UTC'});
const weekdayDate=new Intl.DateTimeFormat('es-AR',{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'});
const dec=(value:number,digits=1)=>value.toFixed(digits).replace('.',',');
const per100=(share:number)=>`${share<0?'-':''}$${dec(Math.abs(share)*100)}`;
const pesos=(value:number)=>`$ ${Math.round(value).toLocaleString('es-AR')}`;
const asDate=(date:string)=>new Date(`${date}T00:00:00Z`);
const daysText=(days:number)=>days===1?'1 día':`${days} días`;
const leftText=(days:number)=>days<=0?'Es el último día del mes':days===1?'Falta 1 día':`Faltan ${days} días`;
const BALANCE_KEY='rentia-cash-balance';
const ADS_STEPS=[-0.5,-0.25,0,0.25,0.5,1];
// En los últimos días del mes ya casi no se puede cambiar el cierre: se muestra y se planifica el que viene.
const NEXT_MONTH_DAYS=7;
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

type CashView=ReturnType<typeof cashflowView>;
type CashResult=CashView['result'];

// Objetivo de ganancia del mes: cuánto falta y dos caminos para llegar (vender más o que te quede más).
// whole: el mes que viene completo, en vez de los días que quedan de este.
function GoalCard({r,money,monthName,today,whole}:{r:GoalBase&{fixed:number;totalDays:number};money:(value:number)=>string;monthName:string;today:string;whole:boolean}) {
  const [text,setText]=useState('');
  // Solo dígitos: los puntos de miles se agregan solos al escribir.
  const target=Number(text.replace(/[^\d]/g,''))||0;
  const plan=useMemo(()=>goalPaths(r,target),[r,target]);
  const chips=useMemo(()=>goalChips(r.projectedProfit,r.fixed),[r.projectedProfit,r.fixed]);
  const onType=(value:string)=>{const digits=value.replace(/[^\d]/g,'').slice(0,12);setText(digits?Number(digits).toLocaleString('es-AR'):'');};
  const tomorrow=new Date(Date.parse(`${today}T00:00:00Z`)+24*60*60*1000).getUTCDate();
  const low=plan!==null&&plan.progress<0.6;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">OBJETIVO DEL MES</span><h3>¿Cuánto querés ganar en {monthName}?</h3><span className="p-sub">{whole?`Escribí un número en pesos y te mostramos qué tendría que pasar en los ${r.totalDays} días de ${monthName}.`:r.daysLeft>0?`Escribí un número en pesos y te mostramos qué tendría que pasar en ${r.daysLeft===1?'el día que queda':`los ${r.daysLeft} días que quedan`}.`:'Hoy es el último día del mes: escribí un número para ver qué tan cerca quedás.'}</span></div></div>
    <div className="p-cf-goalTop">
      <label className="p-cf-goalField"><b>$</b><input inputMode="numeric" value={text} onChange={event=>onType(event.target.value)} placeholder={chips[0]?chips[0].toLocaleString('es-AR'):'0'} aria-label={`Ganancia que querés lograr en ${monthName}, en pesos`}/></label>
      <div className="p-simChips" role="group" aria-label="Montos sugeridos">{chips.map(chip=><button type="button" key={chip} className={target===chip?'p-on':''} onClick={()=>setText(chip.toLocaleString('es-AR'))}>{pesos(chip)}</button>)}</div>
    </div>
    {plan&&<div className="p-cf-progress">
      <div className={`p-cf-progressBar ${low?'p-cf-low':''}`} role="progressbar" aria-valuenow={Math.round(plan.progress*100)} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${plan.progress*100}%`}}/></div>
      <div className="p-cf-progressLabels"><span>Al ritmo de hoy: {money(plan.projected)} de {money(plan.target)} ({Math.round(plan.progress*100)}%)</span><span>{whole?'El mes entero por delante':leftText(r.daysLeft)}</span></div>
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
            {plan.sell.ordersTotal!==null&&<><dt>Órdenes en total<small>{whole?`del 1 al ${r.totalDays} de ${monthName}`:r.daysLeft===1?`el ${tomorrow} de ${monthName}`:`del ${tomorrow} al ${r.totalDays} de ${monthName}`}</small></dt><dd className="p-mono">{plan.sell.ordersTotal.toLocaleString('es-AR')}</dd></>}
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
          {plan.keep.marginNeeded<1?<p>Que de cada $100 te queden {per100(plan.keep.marginNeeded)} en vez de {per100(plan.marginNow||0)}.</p>:<p>{`Aunque te quedara todo lo que vendés, no alcanza: el objetivo pide más de lo que vas a vender en ${whole?monthName:r.daysLeft===1?'el día que queda':`los ${r.daysLeft} días que quedan`}.`}</p>}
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

// El mes que viene, completo y al mismo ritmo: aparece en la última semana, cuando este mes casi no se puede cambiar.
function NextMonthCard({next,slow,money}:{next:NonNullable<CashView['next']>;slow:CashView['slow'];money:(value:number)=>string}) {
  const name=monthLabel.format(asDate(`${next.month}-01`)).split(' ')[0],profit=next.projectedProfit;
  const ordersText=(value:number|null)=>value===null?'':value===1?'1 orden':`Unas ${value.toLocaleString('es-AR')} órdenes`;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">EL MES QUE VIENE</span><h3>{profit<0?`Al ritmo de hoy, en ${name} perderías unos ${money(-profit)}`:`Al ritmo de hoy, en ${name} ganarías unos ${money(profit)}`}</h3><span className="p-sub">Con las ventas y la publicidad de los últimos 14 días, y tus gastos fijos de {name}.</span></div></div>
    <div className="p-cf-twoStats">
      <div className="p-cf-stat"><small>AL RITMO DE HOY FACTURÁS</small><b className="p-mono">{money(next.projectedRevenue)}</b><span>{ordersText(next.ordersAtPace)}</span></div>
      {next.fixed>0&&<div className="p-cf-stat"><small>PARA NO PERDER NECESITÁS</small><b className="p-mono">{next.breakEven!==null?money(next.breakEven):'—'}</b><span>{next.breakEven!==null?ordersText(next.ordersNeeded):'Con lo que deja hoy cada venta después de publicidad, vender más no alcanza: primero bajá la publicidad o subí precios.'}</span></div>}
    </div>
    {slow?.next&&<p className="p-sub" style={{margin:'12px 0 0'}}>{slow.next.projectedProfit<0?`Si las ventas siguen frenadas como estos días, perderías unos ${money(-slow.next.projectedProfit)}.`:`Si las ventas siguen frenadas como estos días, ganarías unos ${money(slow.next.projectedProfit)}.`}</p>}
  </div>;
}

export default function Cashflow({data,error,onRetry,rules,money,onNavigate,canManage=false,usdRate=null}:{data:CashflowData|null;error:boolean;onRetry:()=>void;rules:ScheduleRule[];money:(value:number)=>string;onNavigate:(section:string)=>void;canManage?:boolean;usdRate?:number|null}) {
  // El saldo de hoy sale de las cuentas de Plata disponible. Antes también se podía escribir suelto en el
  // calendario (guardado en este navegador): se sigue usando hasta que carguen la primera cuenta.
  const [balanceText,setBalanceText]=useState(readBalance);
  const [accountsTotal,setAccountsTotal]=useState<number|null>(null);
  const onAccountsTotal=useCallback((total:number|null)=>{
    setAccountsTotal(total);
    if(total!==null){setBalanceText('');try{window.localStorage.removeItem(BALANCE_KEY);}catch{/* no estaba guardado */}}
  },[]);
  const payments=useCashPayments(data?.today||null,usdRate);
  const {importPayments,plannedPayments}=payments;
  const [adsChange,setAdsChange]=useState(0);
  const [priceChange,setPriceChange]=useState(0);
  const [scope,setScope]=useState<'este'|'proximo'|null>(null);
  const view=useMemo(()=>data?cashflowView(data,rules):null,[data,rules]);
  const manualBalance=balanceText.trim()?Number(balanceText.replace(/\./g,'').replace(',','.')):null;
  const handwritten=manualBalance!==null&&Number.isFinite(manualBalance)?manualBalance:null;
  const balance=accountsTotal??handwritten;
  // Misma cuenta que la proyección: mismo ritmo, mismo margen y la misma publicidad por día.
  const schedule=useMemo(()=>data&&view?weeklySchedule({today:data.today,receivables:data.receivables?{...data.receivables,pagoNube:[...data.receivables.pagoNube,...(data.receivables.mercadoPago?.days||[])]}:{pagoNube:[],mercadolibre:{amount:0}},rules,dailySales:view.result.pace,marginBeforeAds:view.result.marginBeforeAds,dailyAds:view.result.dailyAds,openingBalance:balance,importPayments,plannedPayments,goodsRate:view.goodsRate,salesDelay:data.receivables?.salesDelay||null,closeMonth:view.result.profitSoFar!==null?{month:data.month,profitSoFar:view.result.profitSoFar,fixed:view.result.fixed}:null}):[],[data,view,rules,balance,importPayments,plannedPayments]);
  const hasImports=schedule.some(week=>week.imports>0);
  const hasPlanned=schedule.some(week=>week.planned>0);
  const hasStockCovered=schedule.some(week=>Math.round(week.stockCovered)>0);
  const showProfit=schedule.some(week=>week.monthProfit!==null);

  const month=data?.month||new Date().toISOString().slice(0,7);
  const name=monthLabel.format(asDate(`${month}-01`)),monthName=name.split(' ')[0];
  const receivables=data?.receivables;
  const pendingPagoNube=(receivables?.pagoNube||[]).reduce((sum,item)=>sum+item.amount,0);
  // Mercado Pago conectado: lo que libera desde mañana (sin las ventas de Mercado Libre).
  const pendingMercadoPago=receivables?.mercadoPago?.amount||0;
  const pending=receivables?pendingPagoNube+receivables.mercadolibre.amount+pendingMercadoPago:null;
  const unscheduled=receivables&&!receivables.payoutDays?receivables.pagoNubeUnscheduled||0:0;
  const unscheduledText=unscheduled===1?'1 venta con Pago Nube sin fecha de cobro':`${unscheduled} ventas con Pago Nube sin fecha de cobro`;
  const delay=receivables?.salesDelay||null;
  return <>
    <div className="p-head"><div><div className="p-eyebrow">CASHFLOW · {name.toUpperCase()}</div><h1>¿Cómo vas a <em>terminar el mes?</em></h1><p>Cómo cerrarías {monthName} si seguís al ritmo de los últimos 14 días, y qué plata entra y sale en las próximas semanas.</p></div></div>
    {error?<RetryNotice title="No pudimos cargar el mes" onRetry={()=>{onRetry();if(payments.failed)payments.retry();}}/>
    :!view||!data?<div className="p-empty" role="status">Calculando tu mes…</div>
    :(()=>{const r=view.result;const progress=r.breakEven?Math.min(100,view.revenue/r.breakEven*100):0;const noBreakEven=noBreakEvenReason(r);
      const close=r.projectedProfit,today=Number(data.today.slice(8,10)),fixedDay=r.fixed/r.totalDays,left=r.leftPerDay;
      const monthOrders=data.current.metrics.orders;
      // Margen finito y todavía sin cubrir los gastos fijos: cartel amarillo.
      const justo=r.thin&&r.status==='en-camino';
      const coverDay=r.breakEvenDay?dayLabel.format(asDate(r.breakEvenDay)):'fin de mes';
      const coverText=r.breakEven===null?'':r.status==='cubierto'?`Ya cubriste los gastos fijos de ${monthName}.`:r.status==='en-camino'?`Cubrís los gastos fijos alrededor del ${coverDay}.`:`Para cubrir los gastos fijos te faltaría vender ${money(r.shortfall)}.`;
      // Lo que pasa cada día que falta, con las dos partes a la vista: así se entiende por qué sube o baja.
      const dayText=left===null||r.daysLeft<=0?'':left<0?(r.fixed>0?`Cada día que falta, la publicidad se lleva unos ${money(-left)} más de lo que dejan las ventas, y los gastos fijos cuestan ${money(fixedDay)}.`:`Cada día que falta, la publicidad se lleva unos ${money(-left)} más de lo que dejan las ventas.`)
        :r.fixed>0?`Cada día que falta, las ventas dejan unos ${money(left)} después de publicidad y los gastos fijos cuestan ${money(fixedDay)}.`:`Cada día que falta, las ventas dejan unos ${money(left)} después de publicidad.`;
      const slow=r.daysLeft>0||view.next?view.slow:null;
      const reload=()=>{onRetry();if(payments.failed)payments.retry();};
      const nearEnd=r.daysLeft<=NEXT_MONTH_DAYS&&view.next!==null;
      const useNext=nearEnd&&view.next!==null&&(scope??'proximo')==='proximo';
      const nextName=view.next?monthLabel.format(asDate(`${view.next.month}-01`)).split(' ')[0]:'';
      const simBase=useNext?view.nextSimulation:view.simulation,simulation=simBase?simulate(simBase,adsChange,priceChange):null,simName=useNext?nextName:monthName;
      const lastDay=schedule.length?schedule[schedule.length-1].end:null;
      const out=(value:number)=>Math.round(value)>0?money(-value):money(0);
      return <>
      {data.failed?.recent&&<RetryNotice title="No pudimos cargar todas tus ventas recientes" text="Mientras tanto, la cuenta usa el promedio de este mes: puede cambiar cuando carguen." onRetry={reload}/>}
      {r.fixed<=0&&<div className="p-notice p-warning" role="status"><div><b>Cargá tus gastos fijos</b><p>Alquiler, sueldos, herramientas, contador: con ellos calculamos cuánto necesitás vender para no perder plata. Si les ponés el día de pago, aparecen en el calendario.</p></div><button type="button" className="p-btn p-small p-primary" onClick={()=>onNavigate('configuracion')}>Cargar gastos fijos</button></div>}
      {view.incomplete&&<div className="p-note">Cálculo provisorio: hay órdenes de este mes con costos sin cargar. <button type="button" className="p-linkBtn" onClick={()=>onNavigate('calidad')}>Ver qué falta</button></div>}
      {(noBreakEven==='publicidad'||noBreakEven==='costos')&&<div className="p-notice p-warning" role="status"><div><b>Con lo que deja hoy cada venta, vender más no alcanza</b><p>{NO_BREAK_EVEN_TEXT[noBreakEven]}</p></div><button type="button" className="p-btn p-small" onClick={()=>onNavigate(noBreakEven==='publicidad'?'publicidad':'costos')}>{noBreakEven==='publicidad'?'Ver publicidad':'Ver costos'}</button></div>}
      <div className={`p-card p-reveal p-cashHero ${close===null?'':close<0?'p-en-riesgo':justo?'p-cf-justo':r.status==='cubierto'?'p-cubierto':'p-en-camino'}`}>
        <span className="p-eyebrowS">CÓMO CERRÁS {monthName.toUpperCase()}</span>
        <div className="p-cf-heroTitle"><h2>{close===null?`Todavía no hay ventas en ${monthName}`:close<0?`A este ritmo cerrás ${monthName} perdiendo unos ${money(-close)}`:`Cerrás ${monthName} con unos ${money(close)} de ganancia`}</h2>{r.thin&&<span className="p-chip p-a">Te queda muy poco por venta</span>}</div>
        {(close===null?['Con la primera venta te mostramos cómo cerrarías el mes.']:[coverText,noBreakEven==='sin-ritmo'?NO_BREAK_EVEN_TEXT[noBreakEven]:dayText]).filter(Boolean).map(text=><p className="p-sub" key={text}>{text}</p>)}
        {r.breakEven!==null&&<><div className="p-cashBar" role="progressbar" aria-label="Gastos fijos cubiertos" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${progress}%`}}/></div>
        <div className="p-cashBarLabels"><span>{r.status==='cubierto'?'Gastos fijos cubiertos':`Llevás ${money(view.revenue)} de los ${money(r.breakEven)} que cubren los gastos fijos`}</span><span>Día {r.elapsed} de {r.totalDays}</span></div></>}
        {r.usesReference&&<p className="p-sub p-cf-refNote">{monthOrders===0?'Este mes todavía no hay ventas: usamos lo que te dejaron las de los últimos 30 días.':monthOrders===1?'Este mes hay 1 sola venta: para lo que falta usamos lo que te dejaron las de los últimos 30 días.':`Este mes hay solo ${monthOrders} ventas: para lo que falta usamos lo que te dejaron las de los últimos 30 días.`}</p>}
        {slow&&<div className="p-cf-thin"><i aria-hidden="true">!</i><div><b>{slow.noSalesDays<2?`Las ventas se frenaron: en los últimos 5 días vendiste unos ${money(slow.salesPerDay)} por día, contra ${money(r.pace)} del promedio.`:slow.noAdsDays>=2?`Hace ${slow.noSalesDays} días que no hay ventas y ${slow.noAdsDays} que no hay publicidad.`:`Hace ${slow.noSalesDays} días que no hay ventas.`}</b><p>El número de arriba usa el promedio de los últimos 14 días.</p>{slow.close!==null&&r.daysLeft>0&&<p>{slow.close<0?`Si sigue así, cerrás ${monthName} perdiendo unos ${money(-slow.close)}.`:`Si sigue así, cerrás ${monthName} con unos ${money(slow.close)}.`}</p>}</div></div>}
        {r.thin&&r.margin!==null&&!slow&&<div className="p-cf-thin"><i aria-hidden="true">!</i><div><b>Tu margen es muy finito: de cada $100 que vendés te quedan ${dec(r.margin*100)}.</b><p>{r.profitIfAdsUp1!==null&&r.daysLeft>0?`Si desde hoy la publicidad se lleva $1 más de cada $100 que vendés, ${r.profitIfAdsUp1<0?`cerrás ${monthName} en pérdida (${money(r.profitIfAdsUp1)}).`:`tu cierre baja a ${money(r.profitIfAdsUp1)}.`} `:''}Antes de invertir más, mirá el ROAS de tus campañas.</p></div></div>}
      </div>
      <div className="p-grid p-g4" style={{marginBottom:16}}>
        <div className={`p-card p-kpi p-reveal ${r.profitSoFar!==null&&r.profitSoFar<0?'p-tone-r':''}`}><small><span className="p-kpiLabel">Ganancia hasta hoy</span></small><b className="p-mono">{r.profitSoFar!==null?money(r.profitSoFar):'—'}</b><span className="p-sub">{r.profitSoFar!==null?today===1?`Hoy, 1 de ${monthName}`:`Del 1 al ${today} de ${monthName}`:'Todavía no hay ventas este mes.'}</span></div>
        <div className="p-card p-kpi p-reveal" style={{'--i':1} as React.CSSProperties}><small><span className="p-kpiLabel">Vas a facturar</span></small><b className="p-mono">{money(r.projectedRevenue)}</b><span className="p-sub">Llevás {money(view.revenue)} · {money(r.pace)} por día</span></div>
        <div className={`p-card p-kpi p-reveal ${r.remaining?'p-tone-a':''}`} style={{'--i':2} as React.CSSProperties}><small><span className="p-kpiLabel" title="También se llama punto de equilibrio">Para no perder necesitás vender</span></small><b className="p-mono">{r.breakEven!==null?money(r.breakEven):'—'}</b><span className="p-sub">{r.status==='cubierto'?'Ya lo pasaste':r.remaining?(r.ordersNeeded?`Te falta ${money(r.remaining)}: ${r.ordersNeeded===1?'1 orden':`unas ${r.ordersNeeded.toLocaleString('es-AR')} órdenes`}`:`Te falta ${money(r.remaining)}`):noBreakEven==='publicidad'?'La publicidad se lleva más de lo que dejan las ventas':noBreakEven==='costos'?'Las ventas no cubren sus costos':noBreakEven?NO_BREAK_EVEN_TEXT[noBreakEven]:'Sin datos suficientes'}</span></div>
        <div className="p-card p-kpi p-reveal" style={{'--i':3} as React.CSSProperties}><small><span className="p-kpiLabel">Plata por entrar</span></small><b className="p-mono">{pending===null?'—':pending>0||!unscheduled?money(pending):'—'}</b><span className="p-sub">{pending===null?'No pudimos cargarla':unscheduled>0?unscheduledText:pending>0?'De ventas que ya hiciste':'No hay cobros pendientes'}</span></div>
      </div>
      <OrdersNeeded r={r} money={money}/>
      {view.profitPath&&close!==null&&r.profitSoFar!==null&&<div className="p-grid p-g2" style={{marginBottom:16}}>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">DÍA POR DÍA</span><h3>Tu ganancia de {monthName}</h3><span className="p-sub">Línea llena: lo que ganaste. Punteada: lo que viene si seguís igual.<span className="p-soloMouse"> Pasá el mouse por el gráfico.</span><span className="p-soloTouch"> Tocá el gráfico para ver cada día.</span></span></div></div>
          <ProfitChart actual={view.profitPath.actual} projected={view.profitPath.projected} totalDays={r.totalDays} monthName={monthName} money={money}/></div>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">LA CUENTA</span><h3>De dónde sale ese cierre</h3></div></div>
          <ul className="p-weekList p-cf-list p-cf-stack">
            <li><span>{today===1?`Resultado de hoy, 1 de ${monthName}`:`${r.profitSoFar>=0?'Ganaste':'Resultado'} del 1 al ${today} de ${monthName}`}</span><b className={`p-mono ${r.profitSoFar<0?'p-neg':'p-pos'}`}>{money(r.profitSoFar)}</b></li>
            {r.daysLeft>0&&<li><span>Lo que van a dejar las ventas de {r.daysLeft===1?'mañana':`los próximos ${r.daysLeft} días`}</span><small className="p-sub">después de productos, envíos y publicidad</small><b className={`p-mono ${(r.newContribution||0)<0?'p-neg':'p-pos'}`}>{(r.newContribution||0)>0?'+':''}{money(r.newContribution||0)}</b></li>}
            {r.daysLeft>0&&<li><span>Gastos fijos de los días que faltan</span><small className="p-sub">{r.daysLeft} de {r.totalDays} días de {money(r.fixed)}</small><b className={`p-mono ${r.fixedLeft>0?'p-neg':''}`}>{out(r.fixedLeft)}</b></li>}
            <li><span><b>Cierre de {monthName}</b></span><b className={`p-mono ${close<0?'p-neg':''}`} style={{color:close<0?undefined:'var(--amber)'}}>{money(close)}</b></li>
          </ul>
          <details className="p-cf-more"><summary>Ver gastos fijos y cuánto te queda por venta</summary>
            <ul className="p-weekList p-cf-list">
              {r.fixedItems.map(item=><li key={item.name}><span>{item.name}</span><b className="p-mono">{money(item.amount)}</b></li>)}
              {r.fixedItems.length!==1&&<li><span><b>Gastos fijos del mes</b></span><b className="p-mono">{money(r.fixed)}</b></li>}
              <li><span>De cada $100 que vendés te quedan</span><small className="p-sub">después de productos, envíos, comisiones, impuestos y publicidad</small><b className="p-mono">{r.margin!==null?per100(r.margin):'—'}</b></li>
              <li><span>Publicidad por día</span><small className="p-sub">promedio de los últimos 14 días</small><b className="p-mono">{money(r.dailyAds)}</b></li>
            </ul>
            <button type="button" className="p-btn p-small" onClick={()=>onNavigate('configuracion')}>Editar gastos</button>
          </details>
        </div>
      </div>}
      {nearEnd&&view.next&&<NextMonthCard next={view.next} slow={slow} money={money}/>}
      <div className="p-card p-reveal" style={{marginBottom:16}}><div className="p-cardHead"><div><span className="p-eyebrowS">PLATA POR COBRAR</span><h3>Lo que está por entrar</h3><span className="p-sub">De ventas que ya hiciste, con las comisiones descontadas.</span></div></div>
        {!receivables?<RetryNotice title="No pudimos cargar tus cobros" text="El calendario de abajo no los suma hasta que carguen." onRetry={reload}/>:<>
        <ul className="p-weekList p-cf-list">
          {receivables.pagoNube.slice(0,5).map(item=><li key={item.date}><span>Pago Nube · {weekdayDate.format(asDate(item.date))}</span><small className="p-sub">{item.orders} {item.orders===1?'venta':'ventas'}</small><b className="p-mono">{money(item.amount)}</b></li>)}
          {receivables.pagoNube.length>5&&<li><span className="p-sub">Y {receivables.pagoNube.length-5} días más</span><b className="p-mono">{money(receivables.pagoNube.slice(5).reduce((sum,item)=>sum+item.amount,0))}</b></li>}
          {receivables.mercadolibre.orders>0&&<li><span>Mercado Libre · al entregar</span><small className="p-sub">{receivables.mercadolibre.orders} en camino</small><b className="p-mono">{money(receivables.mercadolibre.amount)}</b></li>}
          <MercadoPagoReceivableRows receivables={receivables.mercadoPago} money={money}/>
          {unscheduled>0&&<li><span style={{whiteSpace:'normal'}}>{unscheduledText}</span><button type="button" className="p-btn p-small" onClick={()=>onNavigate('configuracion')}>Cargar el plazo</button></li>}
          {pending!==null&&pending>0?<li><span><b>Total por cobrar</b></span><b className="p-mono">{money(pending)}</b></li>:!unscheduled&&<li><span className="p-sub" style={{whiteSpace:'normal'}}>No hay cobros pendientes.</span></li>}
        </ul>
        {unscheduled>0&&<p className="p-sub" style={{margin:'10px 0 0'}}>Decinos en cuántos días te acredita Pago Nube y el calendario pone cada cobro en su fecha.</p>}
        {receivables.otherOrders>0&&<p className="p-sub" style={{margin:'10px 0 0'}}>{receivables.otherOrders} {receivables.otherOrders===1?'venta reciente se cobró':'ventas recientes se cobraron'} con otros medios (transferencia, efectivo u otros procesadores): no conocemos su fecha.</p>}
        {!receivables.mercadoPago&&(receivables.mercadoPagoOrders||0)>0&&<p className="p-sub" style={{margin:'10px 0 0'}}>{receivables.mercadoPagoOrders===1?'1 venta reciente se cobró con Mercado Pago: la acredita Mercado Pago según tu plazo ahí, así que no la sumamos acá.':`${receivables.mercadoPagoOrders} ventas recientes se cobraron con Mercado Pago: las acredita Mercado Pago según tu plazo ahí, así que no las sumamos acá.`} <button type="button" className="p-linkBtn" onClick={()=>onNavigate('mercado-pago')}>Ver Mercado Pago</button></p>}
        {receivables.mercadoPago&&<p className="p-sub" style={{margin:'10px 0 0'}}>Lo de Mercado Pago sale de tu cuenta de Mercado Pago (sin las ventas de Mercado Libre, que se cuentan al entregarse). <button type="button" className="p-linkBtn" onClick={()=>onNavigate('mercado-pago')}>Ver el detalle</button></p>}
        </>}
      </div>
      <CashAccounts money={money} canManage={canManage} usdRate={usdRate} handwritten={handwritten} onTotal={onAccountsTotal}/>
      <div className="p-card p-reveal" style={{marginBottom:16}}>
        <div className="p-cardHead"><div><span className="p-eyebrowS">PRÓXIMAS SEMANAS</span><h3>Calendario de plata</h3><span className="p-sub">Lo que entra y lo que sale, semana por semana. Es una estimación.</span></div>
          {balance!==null&&<div className="p-balanceField"><span>{accountsTotal!==null?'Saldo de hoy · de tus cuentas':'Saldo de hoy · escrito a mano'}</span><b className="p-mono">{money(balance)}</b></div>}</div>
        {payments.failed&&<RetryNotice title="No pudimos cargar tus pagos anotados o importaciones" text="Puede faltar algún pago en el calendario." onRetry={payments.retry}/>}
        <CardTable><table className="p-cashTable">
          <thead><tr><th>Semana</th><th className="p-r">Cobros pendientes</th><th className="p-r" title="Lo que te dejan las ventas nuevas después de sus costos (no la facturación)">Ventas nuevas</th><th className="p-r">Gastos fijos</th><th className="p-r">Publicidad</th>{hasImports&&<th className="p-r">Importaciones</th>}{hasPlanned&&<th className="p-r" title="Los que anotaste acá abajo o desde Inventario">Pagos anotados</th>}<th className="p-r">Te queda</th>{balance!==null&&<th className="p-r">Tu saldo</th>}{showProfit&&<th className="p-r" title={`Lo que llevás ganado en ${monthName} al final de cada semana`}>Ganancia de {monthName}</th>}</tr></thead>
          <tbody>
            {showProfit&&r.profitSoFar!==null&&<tr className="p-cf-today">
              <td><b>Hasta hoy</b><br/><small className="p-sub">1/{Number(month.slice(5,7))} al {shortDate.format(asDate(data.today))}</small></td>
              {Array.from({length:5+Number(hasImports)+Number(hasPlanned)},(_,index)=><td className="p-r p-mono p-cf-none" key={index}>—</td>)}
              {balance!==null&&<td className={`p-r p-mono ${balance<0?'p-neg':''}`}><b>{money(balance)}</b></td>}
              <td className={`p-r p-mono ${r.profitSoFar<0?'p-neg':'p-pos'}`}><b>{money(r.profitSoFar)}</b></td>
            </tr>}
            {schedule.map(week=>{const items=[...week.fixedItems,...week.importItems,...week.plannedItems],sales=week.salesCash+week.stockCovered;return <tr key={week.start}>
            <td><b>{shortDate.format(asDate(week.start))} al {shortDate.format(asDate(week.end))}</b>{week.days!==7&&<>{' '}<small className="p-sub">· {daysText(week.days)}</small></>}{items.length>0&&<><br/><small className="p-sub">{items.map(item=>`${item.name} el ${shortDate.format(asDate(item.date))}`).join(' · ')}</small></>}</td>
            <td className="p-r p-mono">{money(week.collections)}</td>
            <td className={`p-r p-mono ${sales<0?'p-neg':''}`}>{money(sales)}{Math.round(week.stockCovered)>0&&<><br/><small className="p-sub" title="Mercadería que ya pagaste en un pedido anotado: no se descuenta otra vez">{`+${money(week.stockCovered)} ya pagado`}</small></>}</td>
            <td className={`p-r p-mono ${Math.round(week.fixed)>0?'p-neg':''}`}>{out(week.fixed)}</td>
            <td className={`p-r p-mono ${Math.round(week.ads)>0?'p-neg':''}`}>{out(week.ads)}</td>
            {hasImports&&<td className={`p-r p-mono ${week.imports?'p-neg':''}`}>{out(week.imports)}</td>}
            {hasPlanned&&<td className={`p-r p-mono ${week.planned?'p-neg':''}`}>{out(week.planned)}</td>}
            <td className={`p-r p-mono ${week.net<0?'p-neg':'p-pos'}`}>{money(week.net)}</td>
            {balance!==null&&<td className={`p-r p-mono ${(week.balance||0)<0?'p-neg':''}`}><b>{money(week.balance||0)}</b></td>}
            {showProfit&&<td className={`p-r p-mono ${week.monthProfit!==null&&week.monthProfit<0?'p-neg':''}`}>{week.monthProfit===null?'—':<b style={{color:week.end===`${month}-${String(r.totalDays).padStart(2,'0')}`&&week.monthProfit>=0?'var(--amber)':undefined}}>{money(week.monthProfit)}</b>}</td>}
          </tr>;})}</tbody>
        </table></CardTable>
        {balance===null&&canManage&&<p className="p-sub" style={{margin:'10px 0 0'}}>¿Querés ver cuánta plata te queda cada semana? <button type="button" className="p-linkBtn" onClick={()=>document.getElementById('plata-disponible')?.scrollIntoView({behavior:'smooth',block:'center'})}>Cargá tu saldo de hoy</button></p>}
        {delay&&<p className="p-sub" style={{margin:'10px 0 0'}}>{delay.days===1?'Lo que vendas con Pago Nube entra al día siguiente: lo ponemos en esa fecha.':`Lo que vendas con Pago Nube entra a los ${delay.days} días: lo ponemos en esa fecha.`}</p>}
        <details className="p-cf-more"><summary>Cómo se calcula el calendario</summary><p className="p-sub">Ventas nuevas: lo que te dejan las ventas al ritmo de los últimos 14 días, después de sus costos y suponiendo que reponés la mercadería. Los gastos fijos sin día de pago se reparten parejo en el mes.{showProfit?` La ganancia de ${monthName} no es lo mismo que la plata: cuenta los gastos fijos día por día y no suma cobros de ventas que ya hiciste.`:''}{hasImports?' Los pagos pendientes de importaciones salen en su fecha (los vencidos, en la primera semana).':''}{hasPlanned?' Los pagos anotados también salen en su fecha (los vencidos, en la primera semana).':''}{hasStockCovered?' Un pedido de stock anotado es la reposición de esa mercadería: mientras se vende, no la descontamos otra vez (lo marcamos como «ya pagado»).':''}</p></details>
        <PlannedPayments planned={payments.planned} setPlanned={payments.setPlanned} today={data.today} lastDay={lastDay} money={money} canManage={canManage}/>
      </div>
      {nearEnd&&<div className="p-cf-scope"><b>¿Qué querés planificar?</b><div className="p-tabs" role="group" aria-label="Qué mes planificar"><button type="button" className={useNext?'p-on':undefined} aria-pressed={useNext} onClick={()=>setScope('proximo')}>Todo {nextName}</button><button type="button" className={useNext?undefined:'p-on'} aria-pressed={!useNext} onClick={()=>setScope('este')}>Lo que queda de {monthName}</button></div></div>}
      {useNext&&view.next?<GoalCard key="proximo" r={view.next} money={money} monthName={nextName} today={data.today} whole/>
        :r.profitSoFar!==null&&r.projectedProfit!==null&&<GoalCard key="este" r={r} money={money} monthName={monthName} today={data.today} whole={false}/>}
      <div className="p-card p-reveal" style={{marginBottom:16}}><div className="p-cardHead"><div><span className="p-eyebrowS">SIMULADOR</span><h3>¿Qué pasa si…?</h3><span className="p-sub">Probá cambios y mirá cómo cerraría {simName}.</span></div></div>
        {simulation&&simBase?<>
          <PercentPicker label="Inversión en publicidad" steps={ADS_STEPS} value={adsChange} onChange={setAdsChange} min={-100} max={500} disabled={!simBase.ads} hint={!simBase.ads?'Sin publicidad en los últimos 14 días.':undefined}/>
          <PercentPicker label="Precios" steps={PRICE_STEPS} value={priceChange} onChange={setPriceChange} min={-90} max={300}/>
          <ul className="p-weekList p-cf-list" style={{marginTop:12}}>
            <li><span>Facturación del mes</span><small className="p-sub">{money(simulation.current.revenue)} →</small><b className="p-mono">{money(simulation.scenario.revenue)}</b></li>
            <li><span>Ganancia del mes</span><small className="p-sub">{money(simulation.current.profit)} →</small><b className={`p-mono ${simulation.scenario.profit<0?'p-neg':'p-pos'}`}>{money(simulation.scenario.profit)}</b></li>
            {simulation.scenario.breakEven!==null&&<li><span>Para no perder necesitás vender</span><small className="p-sub">{simulation.current.breakEven!==null?`${money(simulation.current.breakEven)} →`:''}</small><b className="p-mono">{money(simulation.scenario.breakEven)}</b></li>}
            <li><span><b>Diferencia de ganancia</b></span><b className={`p-mono ${simulation.deltaProfit<0?'p-neg':simulation.deltaProfit>0?'p-pos':''}`}>{simulation.deltaProfit>0?'+':''}{money(simulation.deltaProfit)}</b></li>
          </ul>
          <p className="p-sub" style={{margin:'10px 0 0'}}>{simBase.ads?`Supone que la publicidad extra rinde como hoy (ROAS ${simBase.roas.toFixed(2).replace('.',',')}x; en la práctica suele rendir algo menos) y que con otro precio vendés las mismas unidades.`:'Supone que con otro precio vendés las mismas unidades.'} {useNext?'Cuenta el mes entero, al ritmo de los últimos 14 días.':r.daysLeft>0?'Los cambios cuentan desde mañana: lo que ya vendiste queda como está.':'Hoy es el último día del mes: los cambios ya no mueven el cierre.'}</p>
        </>:<div className="p-empty">Cuando haya ventas este mes vas a poder simular escenarios.</div>}
      </div>
      <div className="p-note p-reveal">Todo supone que seguís vendiendo y gastando en publicidad como en los últimos 14 días. No incluye la facturación externa, porque no conocemos sus costos.</div>
    </>;})()}
  </>;
}
