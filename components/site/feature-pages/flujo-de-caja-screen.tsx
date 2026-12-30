'use client';

// Pantalla que se puede tocar de la página "Flujo de caja". Datos ilustrativos.
// Las cuentas siguen las del Cashflow del panel (components/panel/cashflow.tsx y lib/cashflow.ts): lo que ya
// pasó queda como está, lo que falta va al ritmo de ventas y de publicidad de los últimos 14 días, y el
// calendario arranca mañana y corta una semana en el último día del mes.
import { Fragment, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import './flujo-de-caja.css';

const DAY=24*60*60*1000;
const TODAY='2026-12-16',MONTH_DAYS=31,ELAPSED=16,LAST_DAY='2026-12-31';
// Facturación de cada día de diciembre hasta hoy (el 16 todavía está en curso).
const DAILY=[220,455,395,490,560,340,330,470,510,495,530,560,385,360,560,180].map(value=>value*1000);
const METRICS={productCost:2325600,shipping:615600,commissions:478800,taxes:205200,ads:1573200,orders:190};
const FIXED=[{name:'Sueldos',amount:1050000,due:5},{name:'Alquiler del depósito',amount:650000,due:10},{name:'Contador',amount:120000,due:15},{name:'Herramientas y apps',amount:130000,due:null}];
const RECEIVABLES=[
  {from:'Pago Nube',date:'2026-12-17',amount:318000,orders:9},{from:'Pago Nube',date:'2026-12-18',amount:412000,orders:11},{from:'Pago Nube',date:'2026-12-21',amount:390000,orders:14},
  {from:'Pago Nube',date:'2026-12-23',amount:286000,orders:8},{from:'Pago Nube',date:'2026-12-24',amount:344000,orders:10},{from:'Pago Nube',date:'2026-12-28',amount:420000,orders:12},
  {from:'Mercado Pago',date:'2026-12-18',amount:240000,orders:7},{from:'Mercado Pago',date:'2026-12-22',amount:185000,orders:5},
];
const MELI={amount:360000,orders:9};
const PENDING=RECEIVABLES.reduce((sum,item)=>sum+item.amount,0)+MELI.amount;
const IMPORTS=[{name:'Saldo de la importación de envases',date:'2027-01-08',amount:1416000}];
const PLANNED=[{name:'Retiro mío',date:'2026-12-23',amount:400000}];
const ACCOUNTS=[{name:'Mercado Pago',value:'$\u00a01.240.000',ars:1240000},{name:'Banco',value:'$\u00a0860.000',ars:860000},{name:'Dólares',value:'US$\u00a01.500',ars:1770000},{name:'Efectivo',value:'$\u00a0150.000',ars:150000}];
const BALANCE=ACCOUNTS.reduce((sum,account)=>sum+account.ars,0);
// Publicidad por día de los últimos 14 días, y lo que se vende con Pago Nube: 4 de cada 10 pesos, a 14 días.
const DAILY_ADS=105800,ATTRIBUTED_ROAS=3.2,PAGO_NUBE={days:14,share:.4};
const ADS_STEPS=[-0.5,-0.25,0,0.25,0.5,1],PRICE_STEPS=[-0.1,-0.05,0,0.05,0.1,0.15],GOALS=[2000000,2700000,4100000];

const money=(value:number)=>`${Math.round(value)<0?'−\u00a0':''}$\u00a0${Math.abs(Math.round(value)).toLocaleString('es-AR')}`;
const dec=(value:number)=>value.toLocaleString('es-AR',{maximumFractionDigits:1});
const time=(date:string)=>Date.parse(`${date}T00:00:00Z`);
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
const short=(date:string)=>`${Number(date.slice(8,10))}/${Number(date.slice(5,7))}`;
const step=(value:number)=>value===0?'Igual':`${value>0?'+':'−'}${Math.round(Math.abs(value)*100)} %`;
const total=(items:{amount:number}[])=>items.reduce((sum,item)=>sum+item.amount,0);

function monthOf() {
  const revenue=DAILY.reduce((sum,value)=>sum+value,0),fixed=total(FIXED),daysLeft=MONTH_DAYS-ELAPSED;
  const goodsRatio=(METRICS.productCost+METRICS.shipping)/revenue,feeRatio=(METRICS.commissions+METRICS.taxes)/revenue,beforeAds=1-goodsRatio-feeRatio;
  const contribution=revenue*beforeAds-METRICS.ads,margin=contribution/revenue;
  const recent=DAILY.slice(1,15),pace=recent.reduce((sum,value)=>sum+value,0)/recent.length;
  const leftPerDay=pace*beforeAds-DAILY_ADS,newContribution=leftPerDay*daysLeft,missing=fixed-contribution;
  const breakEven=revenue+missing/(leftPerDay/pace),remaining=breakEven-revenue,ticket=revenue/METRICS.orders;
  const fixedLeft=fixed*daysLeft/MONTH_DAYS,profitSoFar=contribution-fixed*ELAPSED/MONTH_DAYS;
  return {revenue,fixed,daysLeft,goodsRatio,feeRatio,beforeAds,contribution,margin,pace,leftPerDay,newContribution,missing,breakEven,remaining,ticket,fixedLeft,profitSoFar,coverDay:ELAPSED+Math.ceil(missing/leftPerDay),projected:revenue+pace*daysLeft,profit:profitSoFar+newContribution-fixedLeft};
}
const MONTH=monthOf();

// Lo vendido hasta hoy no cambia; los cambios cuentan para los días que faltan. La publicidad extra trae
// ventas con el rendimiento de hoy, y con otro precio se venden las mismas unidades.
function simulate(adsChange:number,priceChange:number) {
  const extra=DAILY_ADS*adsChange*ATTRIBUTED_ROAS,revenue=(MONTH.pace+extra)*(1+priceChange);
  const left=revenue-MONTH.goodsRatio*(MONTH.pace+extra)-MONTH.feeRatio*revenue-DAILY_ADS*(1+adsChange);
  return {revenue:MONTH.revenue+revenue*MONTH.daysLeft,profit:MONTH.contribution+left*MONTH.daysLeft-MONTH.fixed,breakEven:left>0?MONTH.revenue+MONTH.missing/(left/revenue):null};
}

function goalOf(target:number) {
  const needed=target-MONTH.profitSoFar+MONTH.fixedLeft,perDay=needed/MONTH.margin/MONTH.daysLeft,cut=(needed-MONTH.newContribution)/MONTH.daysLeft;
  return {perDay,ordersPerDay:perDay/MONTH.ticket,orders:Math.ceil(needed/MONTH.margin/MONTH.ticket),more:perDay/MONTH.pace,margin:needed/(MONTH.pace*MONTH.daysLeft)*100,cut,ads:DAILY_ADS-cut,adsEnough:cut<=DAILY_ADS};
}

function weeksOf() {
  let balance=BALANCE,profit=MONTH.profitSoFar,from=time(TODAY)+DAY;
  const first=from,monthEnd=time(LAST_DAY),newPerDay=MONTH.pace*MONTH.beforeAds;
  return Array.from({length:5},(_,index)=>{
    let to=from+6*DAY;
    if(from<=monthEnd&&to>monthEnd)to=monthEnd;
    const start=from,days=Math.round((to-start)/DAY)+1,inRange=(item:{date:string})=>time(item.date)>=start&&time(item.date)<=to;
    const cobros=RECEIVABLES.filter(inRange),meli=index===0?MELI.amount:0,collections=total(cobros)+meli;
    // Lo que se vende con Pago Nube entra a los 14 días; el resto, en el momento.
    const late=Math.min(days,Math.max(0,Math.round((to-PAGO_NUBE.days*DAY-first)/DAY)+1)),sales=newPerDay*(days*(1-PAGO_NUBE.share)+late*PAGO_NUBE.share);
    const fixedItems:{name:string;date:string;amount:number}[]=[];let spread=0;
    for(let day=start;day<=to;day+=DAY)for(const item of FIXED){if(item.due===null)spread+=item.amount/31;else if(item.due===new Date(day).getUTCDate())fixedItems.push({name:item.name,date:iso(day),amount:item.amount});}
    const importItems=IMPORTS.filter(inRange),plannedItems=PLANNED.filter(inRange),fixed=total(fixedItems)+spread,ads=DAILY_ADS*days;
    const net=collections+sales-fixed-ads-total(importItems)-total(plannedItems);
    balance+=net;
    const inMonth=to<=monthEnd;
    if(inMonth)profit+=newPerDay*days-ads-MONTH.fixed*days/MONTH_DAYS;
    from=to+DAY;
    return {index,from:iso(start),to:iso(to),days,cobros,meli,collections,sales,fixed,spread,fixedItems,ads,importItems,plannedItems,net,balance,profit:inMonth?profit:null};
  });
}
const WEEKS=weeksOf();
const TABS=[['month','El mes'],['weeks','Calendario'],['goal','Objetivo'],['sim','Simulador']] as const;

function Month() {
  const month=MONTH,progress=month.revenue/month.breakEven*100;
  // Ganancia del mes día por día: lo ganado y, punteado, lo que viene.
  const W=700,H=200,P=12,fixedDay=month.fixed/MONTH_DAYS;
  const actual=DAILY.reduce<number[]>((list,value)=>[...list,(list[list.length-1]||0)+value*month.margin-fixedDay],[]);
  const next=Array.from({length:month.daysLeft},(_,index)=>month.profitSoFar+(month.leftPerDay-fixedDay)*(index+1));
  const max=month.profit*1.12,min=Math.min(0,...actual)*1.3-40000;
  const x=(day:number)=>P+day/(MONTH_DAYS-1)*(W-2*P),y=(value:number)=>H-P-(value-min)/(max-min)*(H-2*P);
  const path=(values:number[],offset:number)=>values.map((value,index)=>`${index?'L':'M'}${x(index+offset).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  return <>
    <div className="fjHero">
      <small>CÓMO CERRÁS DICIEMBRE</small>
      <h4>Cerrás diciembre con unos {money(month.profit)} de ganancia</h4>
      <p>Cubrís los gastos fijos alrededor del {month.coverDay} de diciembre. Cada día que falta, las ventas dejan unos {money(month.leftPerDay)} después de publicidad y los gastos fijos cuestan {money(fixedDay)}.</p>
      <div className="fjBar" role="progressbar" aria-label="Gastos fijos cubiertos" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${progress}%`}}/></div>
      <div className="fjBarText"><span>Llevás {money(month.revenue)} de los {money(month.breakEven)} que cubren los gastos fijos</span><span>Día {ELAPSED} de {MONTH_DAYS}</span></div>
    </div>
    <div className="fjKpis">
      <div className="fjKpi g"><small>Ganancia hasta hoy</small><b>{money(month.profitSoFar)}</b><span>Del 1 al {ELAPSED} de diciembre</span></div>
      <div className="fjKpi"><small>Vas a facturar</small><b>{money(month.projected)}</b><span>Llevás {money(month.revenue)} · {money(month.pace)} por día</span></div>
      <div className="fjKpi a"><small>Para no perder necesitás vender</small><b>{money(month.breakEven)}</b><span>Te falta {money(month.remaining)}: unas {Math.ceil(month.remaining/month.ticket)} ventas</span></div>
      <div className="fjKpi"><small>Plata por entrar</small><b>{money(PENDING)}</b><span>De ventas que ya hiciste</span></div>
    </div>
    <div className="fjTwo">
      <div className="fjChart">
        <b>Tu ganancia de diciembre, día por día</b>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Ganancia de diciembre día por día: ${money(month.profitSoFar)} hasta hoy y ${money(month.profit)} al cierre`}>
          <line x1={P} x2={W-P} y1={y(0)} y2={y(0)} stroke="#264560" strokeWidth="1.5"/>
          <path d={path(actual,0)} fill="none" stroke="#21d4c2" strokeWidth="3" strokeLinejoin="round"/>
          <path d={`M${x(ELAPSED-1)},${y(month.profitSoFar)} ${path(next,ELAPSED).replace(/^M/,'L')}`} fill="none" stroke="#32d583" strokeWidth="2.5" strokeDasharray="7 7"/>
          <line x1={x(ELAPSED-1)} x2={x(ELAPSED-1)} y1={P} y2={H-P} stroke="#264560" strokeDasharray="3 5"/>
        </svg>
        <div className="fjLegend"><span><i/>Lo que ganaste</span><span><i className="p"/>Lo que viene si seguís igual</span></div>
      </div>
      <div className="fjChart">
        <b>De dónde sale ese cierre</b>
        <ul className="fjList">
          <li><span>Ganaste del 1 al {ELAPSED} de diciembre</span><b>{money(month.profitSoFar)}</b></li>
          <li><span>Lo que van a dejar las ventas de los próximos {month.daysLeft} días</span><b>+ {money(month.newContribution)}</b></li>
          <li><span>Gastos fijos de los días que faltan</span><b>{money(-month.fixedLeft)}</b></li>
          <li className="total"><span>Cierre de diciembre</span><b>{money(month.profit)}</b></li>
        </ul>
      </div>
    </div>
  </>;
}

function Calendar() {
  const [open,setOpen]=useState(4);
  return <>
    <div className="fjAccounts">{ACCOUNTS.map(account=><span key={account.name}>{account.name}<b>{account.value}</b></span>)}<strong>Saldo de hoy<b>{money(BALANCE)}</b></strong></div>
    <div role="group" aria-label="Calendario de plata de ejemplo">
      <div className="fjRow fjHead"><span>Semana</span><span>Cobros pendientes</span><span>Ventas nuevas</span><span>Gastos fijos</span><span>Publicidad</span><span>Importaciones</span><span>Pagos anotados</span><span>Te queda</span><span>Tu saldo</span><span>Ganancia de diciembre</span></div>
      <div className="fjRow fjToday"><span>Hasta hoy</span>{Array.from({length:7},(_,index)=><span key={index}>—</span>)}<span className="fjBal">{money(BALANCE)}</span><span className="fjPos">{money(MONTH.profitSoFar)}</span></div>
      {WEEKS.map(week=>{const isOpen=open===week.index;return <Fragment key={week.from}>
        <button type="button" className={`fjRow${isOpen?' open':''}`} onClick={()=>setOpen(isOpen?-1:week.index)} aria-expanded={isOpen}>
          <span><ChevronDown aria-hidden="true"/>{week.days===1?`${short(week.to)} · 1 día`:`${short(week.from)} al ${short(week.to)}`}</span>
          <span>{money(week.collections)}</span>
          <span>{money(week.sales)}</span>
          <span>{money(-week.fixed)}</span>
          <span>{money(-week.ads)}</span>
          <span>{money(-total(week.importItems))}</span>
          <span>{money(-total(week.plannedItems))}</span>
          <span className={week.net<0?'fjNeg':'fjPos'}>{money(week.net)}</span>
          <span className="fjBal">{money(week.balance)}</span>
          <span>{week.profit===null?'—':money(week.profit)}</span>
        </button>
        {isOpen&&<div className="pnBreak fjBreak">
          <ol>
            {['Pago Nube','Mercado Pago'].map(from=>{const items=week.cobros.filter(item=>item.from===from);return items.length>0&&<li key={from}><span>{from} · {items.reduce((sum,item)=>sum+item.orders,0)} ventas</span><b>{money(total(items))}</b></li>;})}
            {week.meli>0&&<li><span>Mercado Libre · {MELI.orders} en camino, se cobran al entregar</span><b>{money(week.meli)}</b></li>}
            <li><span>Lo que dejan las ventas nuevas</span><b>{money(week.sales)}</b></li>
            {week.fixedItems.map(item=><li key={item.name}><span>{item.name} · el {short(item.date)}</span><b>{money(-item.amount)}</b></li>)}
            <li><span>Herramientas y apps · repartido en el mes</span><b>{money(-week.spread)}</b></li>
            <li><span>Publicidad</span><b>{money(-week.ads)}</b></li>
            {[...week.importItems,...week.plannedItems].map(item=><li key={item.name}><span>{item.name} · el {short(item.date)}</span><b>{money(-item.amount)}</b></li>)}
            <li className="pnTotal"><span>Te queda</span><b className={week.net<0?'fjNeg':''}>{money(week.net)}</b></li>
          </ol>
        </div>}
      </Fragment>;})}
    </div>
  </>;
}

function Goal() {
  const [text,setText]=useState(GOALS[0].toLocaleString('es-AR')),target=Number(text.replace(/\D/g,''))||0;
  const month=MONTH,goal=goalOf(target),reached=target<=month.profit,share=target?Math.min(100,month.profit/target*100):0;
  const write=(value:string)=>{const digits=value.replace(/\D/g,'').slice(0,10);setText(digits?Number(digits).toLocaleString('es-AR'):'');};
  return <div className="fjSim">
    <div className="fjPick"><span>¿Cuánto querés ganar en diciembre?</span><div className="fjGoal"><label><b>$</b><input inputMode="numeric" value={text} aria-label="Ganancia que querés lograr en diciembre, en pesos" onChange={event=>write(event.target.value)}/></label>
      <div className="fjChips" role="group" aria-label="Montos de ejemplo">{GOALS.map(value=><button type="button" key={value} className={target===value?'on':''} aria-pressed={target===value} onClick={()=>write(String(value))}>{money(value)}</button>)}</div></div></div>
    {target>0&&<div><div className="fjBar" role="progressbar" aria-label="Avance hacia el objetivo" aria-valuenow={Math.round(share)} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${share}%`}}/></div>
      <div className="fjBarText"><span>Al ritmo de hoy: {money(month.profit)} de {money(target)} ({Math.round(share)} %)</span><span>Quedan {month.daysLeft} días</span></div></div>}
    {target>0&&(reached?<p className="fjReached"><b>Al ritmo de hoy ya llegás.</b> Cerrás diciembre con unos {money(month.profit)}.</p>:<div className="fjTwo">
      <div className="fjChart"><b>Camino 1 · Vender más</b><ul className="fjList">
        <li><span>Vender por día<small>hoy vendés {money(month.pace)}</small></span><b>{money(goal.perDay)}</b></li>
        <li><span>Ventas por día<small>hoy hacés unas {dec(month.pace/month.ticket)}</small></span><b>{dec(goal.ordersPerDay)}</b></li>
        <li><span>Ventas en total<small>del 17 al 31 de diciembre</small></span><b>{goal.orders.toLocaleString('es-AR')}</b></li>
      </ul><p>{goal.more>2?`Es ${dec(goal.more)} veces lo que vendés hoy.`:`Es ${Math.round((goal.more-1)*100)} % más de lo que vendés hoy.`}</p></div>
      <div className="fjChart"><b>Camino 2 · Vender lo mismo y que te quede más</b><ul className="fjList">
        <li><span>De cada $&nbsp;100, que te queden<small>hoy te quedan $&nbsp;{dec(month.margin*100)}</small></span><b>$&nbsp;{dec(goal.margin)}</b></li>
        <li><span>Publicidad por día<small>hoy gastás {money(DAILY_ADS)}</small></span><b>{money(Math.max(0,goal.ads))}</b></li>
        {!goal.adsEnough&&<li><span>Y además, que te quede más<small>subiendo precios o bajando costos</small></span><b>{money(goal.cut-DAILY_ADS)} por día</b></li>}
      </ul><p>{goal.adsEnough?`Es bajar la publicidad un ${Math.round(goal.cut/DAILY_ADS*100)} %, o subir precios o bajar costos por lo mismo.`:'Ni sacando toda la publicidad llegás: también hay que subir precios o bajar costos.'}</p></div>
    </div>)}
  </div>;
}

function Simulator() {
  const [ads,setAds]=useState(0),[price,setPrice]=useState(0),now=simulate(0,0),next=simulate(ads,price),delta=next.profit-now.profit;
  return <div className="fjSim">
    <div className="fjPick"><span>Inversión en publicidad</span><div className="fjChips" role="group" aria-label="Cambio en publicidad">{ADS_STEPS.map(value=><button type="button" key={value} className={ads===value?'on':''} aria-pressed={ads===value} onClick={()=>setAds(value)}>{step(value)}</button>)}</div></div>
    <div className="fjPick"><span>Precios</span><div className="fjChips" role="group" aria-label="Cambio en precios">{PRICE_STEPS.map(value=><button type="button" key={value} className={price===value?'on':''} aria-pressed={price===value} onClick={()=>setPrice(value)}>{step(value)}</button>)}</div></div>
    <ul className="fjResult">
      <li><span>Facturación del mes</span><small>{money(now.revenue)} →</small><b>{money(next.revenue)}</b></li>
      <li><span>Ganancia del mes</span><small>{money(now.profit)} →</small><b className={next.profit<0?'fjNeg':''}>{money(next.profit)}</b></li>
      <li><span>Para no perder necesitás vender</span><small>{money(now.breakEven??0)} →</small><b>{next.breakEven===null?'No alcanza':money(next.breakEven)}</b></li>
      <li className="total"><span>Diferencia de ganancia</span><small/><b className={Math.round(delta)<0?'fjNeg':Math.round(delta)>0?'fjPos':''}>{Math.round(delta)>0?'+ ':''}{money(delta)}</b></li>
    </ul>
  </div>;
}

const NOTES={
  month:'Todo supone que seguís vendiendo y gastando en publicidad como en los últimos 14 días. ',
  weeks:'Ventas nuevas: lo que te dejan después de sus costos, suponiendo que reponés lo que vendés. Lo que vendas con Pago Nube entra a los 14 días en este ejemplo. Tocá una semana para ver qué entra y qué sale. ',
  goal:'Escribí otro número y mirá los dos caminos. ',
  sim:`Los cambios cuentan desde mañana: lo que ya vendiste queda como está. Supone que cada peso extra de publicidad vende $\u00a0${ATTRIBUTED_ROAS.toLocaleString('es-AR',{minimumFractionDigits:2})}, como hoy (suele rendir algo menos), y que con otro precio vendés las mismas unidades. `,
};

export default function FlujoDeCajaDemo() {
  const [tab,setTab]=useState<typeof TABS[number][0]>('month'),worst=WEEKS.reduce((min,week)=>week.net<min.net?week:min,WEEKS[0]);
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Cashflow</b><span>Diciembre 2026 · día {ELAPSED} de {MONTH_DAYS}</span>
      <div className="pnSeg fjSeg" role="group" aria-label="Vista">{TABS.map(([key,label])=><button type="button" aria-pressed={tab===key} key={key} className={tab===key?'on':''} onClick={()=>setTab(key)}>{label}</button>)}</div>
    </div>
    <p className="pnHurt"><b>Diciembre viene bien: a este ritmo cubrís tus gastos fijos alrededor del {MONTH.coverDay}.</b> Ojo con la semana del {short(worst.from)} al {short(worst.to)}: entre {[...worst.fixedItems,...worst.importItems].map(item=>`el ${item.name.toLowerCase()}`).join(' y ')}, sale {money(-worst.net)} más de lo que entra.</p>
    {tab==='month'&&<Month/>}
    {tab==='weeks'&&<Calendar/>}
    {tab==='goal'&&<Goal/>}
    {tab==='sim'&&<Simulator/>}
    <small className="pnNote">{NOTES[tab]}Vista ilustrativa con datos de ejemplo.</small>
  </div>;
}
