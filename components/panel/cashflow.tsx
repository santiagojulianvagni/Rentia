'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { goalPlan, NO_BREAK_EVEN_TEXT, noBreakEvenReason, simulate, weeklySchedule, type ScheduleRule, type SimulationBase } from '../../lib/cashflow';
import { cashflowView, type CashflowData } from './use-cashflow';
import CashAccounts from './cash-accounts';
import { importOutflows, type ImportRecord } from '../../lib/imports';

const monthLabel=new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric',timeZone:'UTC'});
const dayLabel=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'});
const shortDate=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'numeric',timeZone:'UTC'});
const weekdayDate=new Intl.DateTimeFormat('es-AR',{weekday:'short',day:'numeric',month:'numeric',timeZone:'UTC'});
const percent=(value:number)=>`${(value*100).toFixed(1).replace('.',',')}%`;
const asDate=(date:string)=>new Date(`${date}T00:00:00Z`);
const BALANCE_KEY='rentia-cash-balance';
const ADS_STEPS=[-0.5,-0.25,0,0.25,0.5,1];
const PRICE_STEPS=[-0.1,-0.05,0,0.05,0.1,0.15];
const signedPercent=(value:number)=>value===0?'Igual':`${value>0?'+':''}${Math.round(value*100)}%`;

// Facturación acumulada del mes, proyección y línea del punto de equilibrio.
function CashflowChart({daily,pace,breakEven,elapsed,totalDays,money,risk}:{daily:number[];pace:number;breakEven:number|null;elapsed:number;totalDays:number;money:(value:number)=>string;risk:boolean}) {
  const W=700,H=240,P={l:8,r:8,t:16,b:24};
  const actual=daily.slice(0,elapsed).reduce<number[]>((list,value)=>[...list,(list[list.length-1]||0)+value],[]);
  const last=actual[actual.length-1]||0;
  const projected=Array.from({length:totalDays-elapsed},(_,index)=>last+pace*(index+1));
  const max=Math.max(1,breakEven?breakEven*1.12:0,(projected[projected.length-1]||last)*1.05);
  const x=(day:number)=>P.l+(day/(totalDays-1||1))*(W-P.l-P.r);
  const y=(value:number)=>H-P.b-(value/max)*(H-P.t-P.b);
  const line=(values:number[],offset:number)=>values.map((value,index)=>`${index?'L':'M'}${x(index+offset).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  const area=actual.length?`${line(actual,0)} L${x(actual.length-1).toFixed(1)},${y(0)} L${x(0)},${y(0)} Z`:'';
  return <svg className="p-cashChart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Facturación acumulada del mes, proyección y punto de equilibrio">
    <defs><linearGradient id="cashArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#21d4c2" stopOpacity=".35"/><stop offset="1" stopColor="#21d4c2" stopOpacity="0"/></linearGradient></defs>
    {breakEven&&<><line x1={P.l} x2={W-P.r} y1={y(breakEven)} y2={y(breakEven)} stroke="#f5c451" strokeWidth="1.5" strokeDasharray="6 6"/><text x={W-P.r} y={y(breakEven)-8} textAnchor="end" fill="#f5c451" fontSize="12" fontWeight="700">Punto de equilibrio · {money(breakEven)}</text></>}
    {area&&<path d={area} fill="url(#cashArea)"/>}
    {actual.length>0&&<path d={line(actual,0)} fill="none" stroke="#21d4c2" strokeWidth="3" strokeLinejoin="round"/>}
    {projected.length>0&&<path d={`M${x(elapsed-1)},${y(last)} ${line(projected,elapsed).replace(/^M/,'L')}`} fill="none" stroke={risk?'#ff8c99':'#32d583'} strokeWidth="2.5" strokeDasharray="7 7"/>}
    <line x1={x(elapsed-1)} x2={x(elapsed-1)} y1={P.t} y2={H-P.b} stroke="#264560" strokeDasharray="3 5"/>
    <text x={x(elapsed-1)} y={H-6} textAnchor="middle" fill="#9bb0c1" fontSize="11">Hoy</text>
    <text x={P.l} y={H-6} fill="#7890a5" fontSize="11">1</text><text x={W-P.r} y={H-6} textAnchor="end" fill="#7890a5" fontSize="11">{totalDays}</text>
  </svg>;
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

// Objetivo de ganancia del mes: cuánto vender (o cuánto margen) para llegar.
function GoalCard({base,money,monthName,days}:{base:SimulationBase;money:(value:number)=>string;monthName:string;days:number}) {
  const [text,setText]=useState('');
  const target=Number(text.replace(/./g,'').replace(',','.'));
  const plan=text&&Number.isFinite(target)&&target>0?goalPlan(base,target,days):null;
  const pct=(value:number)=>`${value.toFixed(1).replace('.',',')}%`;
  return <div className="p-card p-reveal" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">OBJETIVO DEL MES</span><h3>¿Cuánto querés ganar en {monthName}?</h3><span className="p-sub">Te decimos cuánto tenés que vender con tu margen de hoy, o cuánto margen te haría falta vendiendo lo mismo.</span></div></div>
    <div className="p-goalInput"><span className="p-input"><b>$</b><input inputMode="numeric" value={text} placeholder={String(Math.max(0,Math.round(simulate(base,0,0).current.profit*1.2/1000)*1000)||500000)} aria-label="Ganancia que querés lograr este mes" onChange={event=>setText(event.target.value.replace(/[^0-9.,]/g,''))}/></span><small className="p-sub">Proyección actual: {money(simulate(base,0,0).current.profit)} de ganancia</small></div>
    {plan&&(plan.reached?<p className="p-goalReached">Al ritmo de hoy ya llegás: proyectamos {money(plan.currentProfit)} de ganancia para el mes.</p>
    :plan.requiredRevenue===null?<p className="p-sub p-warnLine">Con el margen de hoy, vender más no alcanza: cada venta no cubre sus costos y la publicidad. Primero hay que mejorar el margen (precios, costos o publicidad).</p>
    :<ul className="p-weekList" style={{marginTop:12}}>
      <li><span>Tenés que vender en el mes</span><small className="p-sub">hoy proyectás {money(plan.currentRevenue)}</small><b className="p-mono">{money(plan.requiredRevenue)}</b></li>
      <li><span>Eso es</span><small className="p-sub">más que tu proyección</small><b className="p-mono">{plan.extraPercent!==null?`+${Math.round(plan.extraPercent)}%`:'—'}</b></li>
      {plan.requiredOrders!==null&&<li><span>Órdenes necesarias</span><small className="p-sub">{plan.currentOrders?`hoy proyectás ${Math.round(plan.currentOrders)}`:''}</small><b className="p-mono">{plan.requiredOrders.toLocaleString('es-AR')}</b></li>}
      <li><span>Por día</span><small className="p-sub">promedio</small><b className="p-mono">{money(plan.perDay||0)}</b></li>
      {plan.marginGap!==null&&plan.requiredMargin!==null&&plan.requiredMargin<1&&<li><span>O vendiendo lo mismo</span><small className="p-sub">margen de {pct((plan.margin||0)*100)} a {pct(plan.requiredMargin*100)}</small><b className="p-mono">+{plan.marginGap.toFixed(1).replace('.',',')} pts</b></li>}
    </ul>)}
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
  const [adsChange,setAdsChange]=useState(0);
  const [priceChange,setPriceChange]=useState(0);
  const view=useMemo(()=>data?cashflowView(data,rules):null,[data,rules]);
  const manualBalance=balanceText.trim()?Number(balanceText.replace(/\./g,'').replace(',','.')):null;
  const balance=accountsTotal??manualBalance;
  const importPayments=useMemo(()=>data?importOutflows(imports,usdRate,data.today):[],[imports,usdRate,data]);
  const schedule=useMemo(()=>data&&view?weeklySchedule({today:data.today,receivables:data.receivables||{pagoNube:[],mercadolibre:{amount:0}},rules,dailySales:view.result.pace,marginBeforeAds:view.marginBeforeAds,dailyAds:view.recentAds,openingBalance:balance!==null&&Number.isFinite(balance)?balance:null,importPayments}):[],[data,view,rules,balance,importPayments]);
  const hasImports=schedule.some(week=>week.imports>0);
  const simulation=view?.simulation?simulate(view.simulation,adsChange,priceChange):null;
  const saveBalance=(value:string)=>{const clean=value.replace(/[^0-9.,-]/g,'');setBalanceText(clean);try{window.localStorage.setItem(BALANCE_KEY,clean);}catch{/* Solo es una comodidad de este navegador. */}};

  const month=data?.month||new Date().toISOString().slice(0,7);
  const name=monthLabel.format(asDate(`${month}-01`)),monthName=name.split(' ')[0];
  const receivables=data?.receivables;
  const pendingPagoNube=(receivables?.pagoNube||[]).reduce((sum,item)=>sum+item.amount,0);
  return <>
    <div className="p-head"><div><div className="p-eyebrow">CASHFLOW · {name.toUpperCase()}</div><h1>¿Cómo vas a <em>terminar el mes?</em></h1><p>Cuánto tenés que vender para cubrir tus gastos fijos, qué plata está por entrar y cómo cerrarías {monthName} si seguís al ritmo de los últimos 14 días.</p></div></div>
    {error?<div className="p-empty" role="alert">No pudimos cargar el mes. Probá de nuevo en unos minutos.</div>
    :!view||!data?<div className="p-empty" role="status">Calculando tu mes…</div>
    :(()=>{const r=view.result;const progress=r.breakEven?Math.min(100,view.revenue/r.breakEven*100):0;const noBreakEven=noBreakEvenReason(r);return <>
      {r.fixed<=0&&<div className="p-notice p-warning" role="status"><div><b>Cargá tus gastos fijos</b><p>Alquiler, sueldos, herramientas, contador: con ellos calculamos cuánto necesitás vender para no perder plata. Si les ponés el día de pago, aparecen en el calendario.</p></div><button type="button" className="p-btn p-small p-primary" onClick={()=>onNavigate('configuracion')}>Cargar gastos fijos</button></div>}
      {view.incomplete&&<div className="p-note">Cálculo provisorio: hay órdenes de este mes con costos sin cargar. <button type="button" className="p-linkBtn" onClick={()=>onNavigate('calidad')}>Ver qué falta</button></div>}
      {(noBreakEven==='publicidad'||noBreakEven==='costos')&&<div className="p-notice p-warning" role="status"><div><b>Con el margen de hoy no hay punto de equilibrio</b><p>{NO_BREAK_EVEN_TEXT[noBreakEven]}</p></div><button type="button" className="p-btn p-small" onClick={()=>onNavigate(noBreakEven==='publicidad'?'publicidad':'costos')}>{noBreakEven==='publicidad'?'Ver publicidad':'Ver costos'}</button></div>}
      {r.breakEven!==null&&<div className={`p-card p-reveal p-cashHero p-${r.status}`}>
        <span className="p-eyebrowS">PUNTO DE EQUILIBRIO</span>
        <h2>{r.status==='cubierto'?`¡Ya cubriste los gastos fijos de ${monthName}!`:r.status==='en-camino'?`Vas bien: los cubrís alrededor del ${r.breakEvenDay?dayLabel.format(asDate(r.breakEvenDay)):'fin de mes'}`:`A este ritmo te faltarían ${money(r.shortfall)}`}</h2>
        <p className="p-sub">{r.status==='cubierto'?'Desde acá, cada venta suma ganancia.':`Llevás ${money(view.revenue)} de ${money(r.breakEven)}. ${r.perDay!==null?`Necesitás ${money(r.perDay)} por día${r.ordersNeeded?` (unas ${r.ordersNeeded} órdenes más)`:''}.`:''}`}</p>
        <div className="p-cashBar" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${progress}%`}}/></div>
        <div className="p-cashBarLabels"><span>{Math.round(progress)}% cubierto</span><span>Día {r.elapsed} de {r.totalDays}</span></div>
      </div>}
      <div className="p-grid p-g4" style={{marginBottom:16}}>
        <div className="p-card p-kpi p-reveal"><small><span className="p-kpiLabel">Punto de equilibrio</span></small><b className="p-mono">{r.breakEven!==null?money(r.breakEven):'—'}</b><span className="p-sub">{noBreakEven==='publicidad'||noBreakEven==='costos'?'No existe con el margen de hoy':noBreakEven==='sin-gastos-fijos'?'Cargá tus gastos fijos':'Facturación necesaria en el mes'}</span></div>
        <div className={`p-card p-kpi p-reveal ${r.remaining?'p-tone-a':''}`} style={{'--i':1} as React.CSSProperties}><small><span className="p-kpiLabel">Te falta vender</span></small><b className="p-mono">{r.remaining!==null?money(r.remaining):'—'}</b><span className="p-sub">{r.perDay!==null&&r.remaining?`${money(r.perDay)} por día`:r.status==='cubierto'?'Ya lo superaste':noBreakEven==='publicidad'?'La publicidad se lleva más de lo que dejan las ventas':noBreakEven==='costos'?'Las ventas no cubren sus costos':noBreakEven?NO_BREAK_EVEN_TEXT[noBreakEven]:'Sin datos suficientes'}</span></div>
        <div className="p-card p-kpi p-reveal" style={{'--i':2} as React.CSSProperties}><small><span className="p-kpiLabel">Facturación proyectada</span></small><b className="p-mono">{money(r.projectedRevenue)}</b><span className="p-sub">Al ritmo de {money(r.pace)} por día</span></div>
        <div className={`p-card p-kpi p-reveal ${r.projectedProfit!==null&&r.projectedProfit<0?'p-tone-r':'p-hero'}`} style={{'--i':3} as React.CSSProperties}><small><span className="p-kpiLabel">Ganancia proyectada</span></small><b className="p-mono">{r.projectedProfit!==null?money(r.projectedProfit):'—'}</b><span className="p-sub">Después de gastos fijos</span></div>
      </div>
      <div className="p-grid p-g2" style={{marginBottom:16}}>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">EL MES DÍA POR DÍA</span><h3>Vendido y proyectado</h3><span className="p-sub">Línea llena: lo vendido. Punteada: la proyección.</span></div></div>
          <CashflowChart daily={view.daily} pace={r.pace} breakEven={r.breakEven} elapsed={r.elapsed} totalDays={r.totalDays} money={money} risk={r.status==='en-riesgo'}/></div>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">PLATA POR COBRAR</span><h3>Lo que está por entrar</h3><span className="p-sub">De ventas que ya hiciste, sin comisiones.</span></div></div>
          <ul className="p-weekList">
            {(receivables?.pagoNube||[]).slice(0,5).map(item=><li key={item.date}><span>Pago Nube · {weekdayDate.format(asDate(item.date))}</span><small className="p-sub">{item.orders} {item.orders===1?'venta':'ventas'}</small><b className="p-mono">{money(item.amount)}</b></li>)}
            {(receivables?.pagoNube.length||0)>5&&<li><span className="p-sub">Y {receivables!.pagoNube.length-5} días más</span><b className="p-mono">{money(receivables!.pagoNube.slice(5).reduce((sum,item)=>sum+item.amount,0))}</b></li>}
            {receivables&&receivables.mercadolibre.orders>0&&<li><span>Mercado Libre · al entregar</span><small className="p-sub">{receivables.mercadolibre.orders} en camino</small><b className="p-mono">{money(receivables.mercadolibre.amount)}</b></li>}
            {receivables&&(pendingPagoNube>0||receivables.mercadolibre.amount>0)?<li><span><b>Total por cobrar</b></span><b className="p-mono">{money(pendingPagoNube+receivables.mercadolibre.amount)}</b></li>:<li><span className="p-sub" style={{whiteSpace:'normal'}}>No hay cobros pendientes de Pago Nube ni ventas de Mercado Libre en camino.</span></li>}
          </ul>
          {receivables&&!receivables.payoutDays&&<p className="p-sub" style={{margin:'10px 0 0'}}>{(receivables.pagoNubeUnscheduled||0)>0?`${receivables.pagoNubeUnscheduled===1?'1 venta reciente con Pago Nube todavía no tiene':`${receivables.pagoNubeUnscheduled} ventas recientes con Pago Nube todavía no tienen`} fecha de cobro. `:''}Para estimar los cobros de Pago Nube, configurá el plazo de acreditación en <button type="button" className="p-linkBtn" onClick={()=>onNavigate('configuracion')}>Envíos y comisiones</button>.</p>}
          {receivables&&receivables.otherOrders>0&&<p className="p-sub" style={{margin:'10px 0 0'}}>{receivables.otherOrders} {receivables.otherOrders===1?'venta reciente se cobró':'ventas recientes se cobraron'} con otros medios (transferencia, efectivo u otros procesadores): no conocemos su fecha.</p>}
          {receivables&&(receivables.mercadoPagoOrders||0)>0&&<p className="p-sub" style={{margin:'10px 0 0'}}>{receivables.mercadoPagoOrders===1?'1 venta reciente se cobró con Mercado Pago: la acredita Mercado Pago según tu plazo ahí, así que no la sumamos acá.':`${receivables.mercadoPagoOrders} ventas recientes se cobraron con Mercado Pago: las acredita Mercado Pago según tu plazo ahí, así que no las sumamos acá.`}</p>}
        </div>
      </div>
      <CashAccounts money={money} canManage={canManage} usdRate={usdRate} onTotal={onAccountsTotal}/>
      <div className="p-card p-reveal" style={{marginBottom:16}}>
        <div className="p-cardHead"><div><span className="p-eyebrowS">PRÓXIMAS SEMANAS</span><h3>Calendario de plata</h3><span className="p-sub">Entradas y salidas estimadas, semana por semana.</span></div>
          {accountsTotal!==null?<div className="p-balanceField"><span>Saldo de hoy · de tus cuentas</span><b className="p-mono">{money(accountsTotal)}</b></div>:<label className="p-balanceField"><span>Saldo de hoy · opcional</span><span className="p-input"><span>$</span><input value={balanceText} onChange={event=>saveBalance(event.target.value)} inputMode="decimal" placeholder="0" aria-label="Saldo disponible hoy"/></span></label>}</div>
        <div className="p-tableWrap"><table className="p-cashTable">
          <thead><tr><th>Semana</th><th className="p-r">Cobros</th><th className="p-r" title="Lo que te dejan las ventas nuevas al ritmo actual, después de sus costos (no la facturación)">Margen de ventas nuevas</th><th className="p-r">Gastos fijos</th><th className="p-r">Publicidad</th>{hasImports&&<th className="p-r">Importaciones</th>}<th className="p-r">Neto</th>{balance!==null&&<th className="p-r">Saldo</th>}</tr></thead>
          <tbody>{schedule.map(week=><tr key={week.start}>
            <td><b>{shortDate.format(asDate(week.start))} al {shortDate.format(asDate(week.end))}</b>{[...week.fixedItems,...week.importItems].length>0&&<><br/><small className="p-sub">{[...week.fixedItems,...week.importItems].map(item=>`${item.name} el ${shortDate.format(asDate(item.date))}`).join(' · ')}</small></>}</td>
            <td className="p-r p-mono">{money(week.collections)}</td>
            <td className="p-r p-mono">{money(week.newSales)}</td>
            <td className="p-r p-mono p-neg">−{money(week.fixed)}</td>
            <td className="p-r p-mono p-neg">−{money(week.ads)}</td>
            {hasImports&&<td className="p-r p-mono p-neg">{week.imports?`−${money(week.imports)}`:money(0)}</td>}
            <td className={`p-r p-mono ${week.net<0?'p-neg':'p-pos'}`}>{money(week.net)}</td>
            {balance!==null&&<td className={`p-r p-mono ${(week.balance||0)<0?'p-neg':''}`}><b>{money(week.balance||0)}</b></td>}
          </tr>)}</tbody>
        </table></div>
        <p className="p-sub" style={{margin:'10px 0 0'}}>Margen de ventas nuevas: lo que te dejan las ventas al ritmo actual, suponiendo que reponés la mercadería que vendés. Los gastos sin día de pago se reparten parejo en el mes.{hasImports?' Los pagos pendientes de importaciones salen en su fecha (los vencidos, en la semana de hoy).':''}{accountsTotal===null?' El saldo escrito a mano queda guardado solo en este navegador.':''}</p>
      </div>
      {view.simulation&&<GoalCard base={view.simulation} money={money} monthName={monthName} days={view.result.totalDays}/>}
      <div className="p-grid p-g2" style={{marginBottom:16}}>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">SIMULADOR</span><h3>¿Qué pasa si…?</h3><span className="p-sub">Probá cambios y mirá cómo cerraría {monthName}.</span></div></div>
          {simulation?<>
            <PercentPicker label="Inversión en publicidad" steps={ADS_STEPS} value={adsChange} onChange={setAdsChange} min={-100} max={500} disabled={!view.simulation?.ads} hint={!view.simulation?.ads?'Sin inversión publicitaria este mes.':undefined}/>
            <PercentPicker label="Precios" steps={PRICE_STEPS} value={priceChange} onChange={setPriceChange} min={-90} max={300}/>
            <ul className="p-weekList" style={{marginTop:12}}>
              <li><span>Facturación del mes</span><small className="p-sub">{money(simulation.current.revenue)} →</small><b className="p-mono">{money(simulation.scenario.revenue)}</b></li>
              <li><span>Ganancia del mes</span><small className="p-sub">{money(simulation.current.profit)} →</small><b className={`p-mono ${simulation.scenario.profit<0?'p-neg':'p-pos'}`}>{money(simulation.scenario.profit)}</b></li>
              {simulation.scenario.breakEven!==null&&<li><span>Punto de equilibrio</span><small className="p-sub">{simulation.current.breakEven!==null?`${money(simulation.current.breakEven)} →`:''}</small><b className="p-mono">{money(simulation.scenario.breakEven)}</b></li>}
              <li><span><b>Diferencia de ganancia</b></span><b className={`p-mono ${simulation.deltaProfit<0?'p-neg':'p-pos'}`}>{simulation.deltaProfit>0?'+':''}{money(simulation.deltaProfit)}</b></li>
            </ul>
            <p className="p-sub" style={{margin:'10px 0 0'}}>{view.simulation!.ads?`Supone que la publicidad extra rinde como hoy (ROAS ${view.simulation!.roas.toFixed(2).replace('.',',')}x; en la práctica suele rendir algo menos) y que con otro precio vendés las mismas unidades.`:'Supone que con otro precio vendés las mismas unidades.'}</p>
          </>:<div className="p-empty">Cuando haya ventas este mes vas a poder simular escenarios.</div>}
        </div>
        <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">CÓMO LO CALCULAMOS</span><h3>Tus números del mes</h3></div><button type="button" className="p-btn p-small" onClick={()=>onNavigate('configuracion')}>Editar gastos</button></div>
          <ul className="p-weekList">
            <li><span>Margen de contribución</span><b className="p-mono">{r.margin!==null?percent(r.margin):'—'}</b></li>
            <li><span className="p-sub" style={{whiteSpace:'normal'}}>{r.margin!==null&&r.margin>0?`De cada $100 que vendés, te quedan $${Math.round(r.margin*100)} para pagar gastos fijos.`:'Lo que queda de cada venta después de productos, envíos, comisiones, impuestos y publicidad.'}</span></li>
            {r.fixedItems.map(item=><li key={item.name}><span>{item.name}</span><b className="p-mono">{money(item.amount)}</b></li>)}
            <li><span><b>Gastos fijos del mes</b></span><b className="p-mono">{money(r.fixed)}</b></li>
            <li><span>Ganancia hasta hoy</span><b className={`p-mono ${(r.profitSoFar||0)<0?'p-neg':'p-pos'}`}>{r.profitSoFar!==null?money(r.profitSoFar):'—'}</b></li>
          </ul>
        </div>
      </div>
      <div className="p-note p-reveal">Las proyecciones suponen que seguís vendiendo como en los últimos 14 días. No incluyen la facturación externa, porque no conocemos sus costos. Los cobros son estimados con el plazo de Pago Nube y el estado de envío de Mercado Libre.</div>
    </>;})()}
  </>;
}
