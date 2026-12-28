'use client';

// Pantalla que se puede tocar de la página "Flujo de caja". Datos ilustrativos.
// Las cuentas siguen las del panel (lib/cashflow.ts): punto de equilibrio = gastos fijos ÷ margen
// después de publicidad, proyección al ritmo de los últimos 14 días, calendario de 5 semanas y simulador.
import { Fragment, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import './flujo-de-caja.css';

const DAY=24*60*60*1000;
const TODAY='2026-12-16',MONTH_DAYS=31,ELAPSED=16;
// Facturación de cada día de diciembre hasta hoy (el 16 todavía está en curso).
const DAILY=[220,455,395,490,560,340,330,470,510,495,530,560,385,360,560,180].map(value=>value*1000);
const METRICS={productCost:2325600,shipping:615600,commissions:478800,taxes:205200,ads:1573200,orders:190};
const FIXED=[{name:'Sueldos',amount:1050000,due:5},{name:'Alquiler del depósito',amount:650000,due:10},{name:'Contador',amount:120000,due:15},{name:'Herramientas y apps',amount:130000,due:null}];
const PAGO_NUBE=[{date:'2026-12-17',amount:318000,orders:9},{date:'2026-12-18',amount:412000,orders:11},{date:'2026-12-21',amount:390000,orders:14},{date:'2026-12-23',amount:286000,orders:8},{date:'2026-12-24',amount:344000,orders:10},{date:'2026-12-28',amount:420000,orders:12}];
const MELI={amount:360000,orders:9};
const IMPORTS=[{name:'Saldo de la importación de envases',date:'2027-01-08',amount:1416000}];
const ACCOUNTS=[{name:'Mercado Pago',value:'$\u00a01.240.000',ars:1240000},{name:'Banco',value:'$\u00a0860.000',ars:860000},{name:'Dólares',value:'US$\u00a01.500',ars:1770000},{name:'Efectivo',value:'$\u00a0150.000',ars:150000}];
const DAILY_ADS=105000,ATTRIBUTED_ROAS=3.2;
const ADS_STEPS=[-0.5,-0.25,0,0.25,0.5,1],PRICE_STEPS=[-0.1,-0.05,0,0.05,0.1,0.15];

const money=(value:number)=>`${value<0?'−\u00a0':''}$\u00a0${Math.abs(Math.round(value)).toLocaleString('es-AR')}`;
const time=(date:string)=>Date.parse(`${date}T00:00:00Z`);
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
const short=(date:string)=>`${Number(date.slice(8,10))}/${Number(date.slice(5,7))}`;
const step=(value:number)=>value===0?'Igual':`${value>0?'+':''}${Math.round(value*100)} %`;

type Base={revenue:number;goods:number;fees:number;ads:number;fixed:number;roas:number};
// Igual que el simulador del panel: la publicidad extra trae ventas con el rendimiento de hoy, y con
// otro precio se venden las mismas unidades (mercadería y envíos no cambian; comisiones e impuestos sí).
function simulate(base:Base,adsChange:number,priceChange:number) {
  const outcome=(adsDelta:number,price:number)=>{
    const extra=base.ads*adsDelta*base.roas,volume=1+extra/base.revenue,revenue=(base.revenue+extra)*(1+price);
    const variable=base.goods*volume+base.fees/base.revenue*revenue+base.ads*(1+adsDelta);
    const margin=1-variable/revenue;
    return {revenue,profit:revenue-variable-base.fixed,breakEven:margin>0?base.fixed/margin:null};
  };
  return {current:outcome(0,0),scenario:outcome(adsChange,priceChange)};
}

function monthOf() {
  const revenue=DAILY.reduce((sum,value)=>sum+value,0);
  const fixed=FIXED.reduce((sum,item)=>sum+item.amount,0);
  const variable=METRICS.productCost+METRICS.shipping+METRICS.commissions+METRICS.taxes+METRICS.ads;
  const margin=1-variable/revenue,marginBeforeAds=margin+METRICS.ads/revenue;
  const breakEven=fixed/margin,daysLeft=MONTH_DAYS-ELAPSED;
  const recent=DAILY.slice(1,15),pace=recent.reduce((sum,value)=>sum+value,0)/recent.length;
  const projected=revenue+pace*daysLeft,remaining=Math.max(0,breakEven-revenue);
  const coverDay=ELAPSED+Math.ceil(remaining/pace);
  const scale=projected/revenue;
  const base:Base={revenue:projected,goods:(METRICS.productCost+METRICS.shipping)*scale,fees:(METRICS.commissions+METRICS.taxes)*scale,ads:METRICS.ads*scale,fixed,roas:ATTRIBUTED_ROAS};
  return {revenue,fixed,margin,marginBeforeAds,breakEven,daysLeft,pace,projected,remaining,perDay:remaining/daysLeft,ordersNeeded:Math.ceil(remaining/(revenue/METRICS.orders)),coverDay,projectedProfit:projected*margin-fixed,base};
}
const MONTH=monthOf();

// Calendario: 5 bloques de 7 días desde hoy, como en el panel.
function weeksOf(month:typeof MONTH) {
  let balance=ACCOUNTS.reduce((sum,account)=>sum+account.ars,0);
  return Array.from({length:5},(_,index)=>{
    const from=time(TODAY)+index*7*DAY,to=from+6*DAY,inRange=(date:string)=>time(date)>=from&&time(date)<=to;
    const pagoNube=PAGO_NUBE.filter(item=>inRange(item.date)),meli=index===0?MELI.amount:0;
    const collections=pagoNube.reduce((sum,item)=>sum+item.amount,0)+meli;
    const fixedItems:{name:string;date:string;amount:number}[]=[];let spread=0;
    for(let day=from;day<=to;day+=DAY){const date=new Date(day);for(const item of FIXED){if(item.due===null)spread+=item.amount/31;else if(item.due===date.getUTCDate())fixedItems.push({name:item.name,date:iso(day),amount:item.amount});}}
    const importItems=IMPORTS.filter(item=>inRange(item.date));
    const fixed=fixedItems.reduce((sum,item)=>sum+item.amount,0)+spread,imports=importItems.reduce((sum,item)=>sum+item.amount,0);
    const newSales=month.pace*month.marginBeforeAds*7,adsOut=DAILY_ADS*7;
    const net=collections+newSales-fixed-adsOut-imports;balance+=net;
    return {index,from:iso(from),to:iso(to),pagoNube,meli,collections,newSales,fixed,spread,fixedItems,ads:adsOut,imports,importItems,net,balance};
  });
}
const WEEKS=weeksOf(MONTH);

export default function FlujoDeCajaDemo() {
  const [tab,setTab]=useState<'month'|'weeks'|'sim'>('month');
  const [open,setOpen]=useState(3);
  const [ads,setAds]=useState(0);
  const [price,setPrice]=useState(0);
  const month=MONTH,weeks=WEEKS;
  const worst=weeks.reduce((min,week)=>week.net<min.net?week:min,weeks[0]);
  const sim=simulate(month.base,ads,price),delta=sim.scenario.profit-sim.current.profit;
  const progress=Math.min(100,month.revenue/month.breakEven*100);
  // Gráfico: facturación acumulada, proyección y la línea del punto de equilibrio.
  const W=700,H=220,P=12;
  const actual=DAILY.reduce<number[]>((list,value)=>[...list,(list[list.length-1]||0)+value],[]);
  const projection=Array.from({length:month.daysLeft},(_,index)=>month.revenue+month.pace*(index+1));
  const max=Math.max(month.breakEven*1.12,projection[projection.length-1]*1.05);
  const x=(day:number)=>P+day/(MONTH_DAYS-1)*(W-2*P),y=(value:number)=>H-P-value/max*(H-2*P);
  const path=(values:number[],offset:number)=>values.map((value,index)=>`${index?'L':'M'}${x(index+offset).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Flujo de caja</b><span>Diciembre 2026 · día {ELAPSED} de {MONTH_DAYS}</span>
      <div className="pnSeg fjSeg" role="tablist" aria-label="Vista">{([['month','El mes'],['weeks','Próximas semanas'],['sim','Simulador']] as const).map(([key,label])=><button type="button" role="tab" aria-selected={tab===key} key={key} className={tab===key?'on':''} onClick={()=>setTab(key)}>{label}</button>)}</div>
    </div>
    <p className="pnHurt"><b>Diciembre viene bien: a este ritmo cubrís tus gastos fijos alrededor del {month.coverDay} de diciembre.</b> Ojo con la semana del {short(worst.from)} al {short(worst.to)}: entre {[...worst.fixedItems,...worst.importItems].map(item=>`el ${item.name.toLowerCase()}`).join(' y ')} sale {money(-worst.net)} más de lo que entra.</p>

    {tab==='month'&&<>
      <div className="fjHero">
        <small>CÓMO CERRÁS DICIEMBRE</small>
        <h4>Cerrás diciembre con unos {money(month.projectedProfit)} de ganancia</h4>
        <p>Cubrís los gastos fijos alrededor del {month.coverDay} de diciembre. Llevás {money(month.revenue)} de {money(month.breakEven)}. Necesitás {money(month.perDay)} por día (unas {month.ordersNeeded} órdenes más).</p>
        <div className="fjBar" role="progressbar" aria-label="Punto de equilibrio cubierto" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><i style={{width:`${progress}%`}}/></div>
        <div className="fjBarText"><span>{Math.round(progress)} % cubierto</span><span>Día {ELAPSED} de {MONTH_DAYS}</span></div>
      </div>
      <div className="fjKpis">
        <div className="fjKpi"><small>Punto de equilibrio</small><b>{money(month.breakEven)}</b><span>Facturación necesaria en el mes</span></div>
        <div className="fjKpi a"><small>Te falta vender</small><b>{money(month.remaining)}</b><span>{money(month.perDay)} por día</span></div>
        <div className="fjKpi"><small>Facturación proyectada</small><b>{money(month.projected)}</b><span>Al ritmo de {money(month.pace)} por día</span></div>
        <div className="fjKpi g"><small>Ganancia proyectada</small><b>{money(month.projectedProfit)}</b><span>Después de gastos fijos</span></div>
      </div>
      <div className="fjChart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Facturación acumulada de diciembre, proyección y punto de equilibrio">
          <line x1={P} x2={W-P} y1={y(month.breakEven)} y2={y(month.breakEven)} stroke="#f5c451" strokeWidth="2" strokeDasharray="6 6"/>
          <path d={`${path(actual,0)} L${x(ELAPSED-1)},${y(0)} L${x(0)},${y(0)} Z`} fill="rgba(33,212,194,.14)"/>
          <path d={path(actual,0)} fill="none" stroke="#21d4c2" strokeWidth="3" strokeLinejoin="round"/>
          <path d={`M${x(ELAPSED-1)},${y(month.revenue)} ${path(projection,ELAPSED).replace(/^M/,'L')}`} fill="none" stroke="#32d583" strokeWidth="2.5" strokeDasharray="7 7"/>
          <line x1={x(ELAPSED-1)} x2={x(ELAPSED-1)} y1={P} y2={H-P} stroke="#264560" strokeDasharray="3 5"/>
        </svg>
        <div className="fjLegend"><span><i/>Vendido hasta hoy</span><span><i className="p"/>Proyección a fin de mes</span><span><i className="b"/>Punto de equilibrio: {money(month.breakEven)}</span></div>
      </div>
    </>}

    {tab==='weeks'&&<>
      <div className="fjAccounts">{ACCOUNTS.map(account=><span key={account.name}>{account.name}<b>{account.value}</b></span>)}<strong>Saldo de hoy<b>{money(ACCOUNTS.reduce((sum,account)=>sum+account.ars,0))}</b></strong></div>
      <div role="group" aria-label="Calendario de plata de ejemplo">
        <div className="fjRow fjHead"><span>Semana</span><span>Cobros</span><span>Ventas nuevas*</span><span>Gastos fijos</span><span>Publicidad</span><span>Importac.</span><span>Neto</span><span>Saldo</span></div>
        {weeks.map(week=>{const isOpen=open===week.index;return <Fragment key={week.from}>
          <button type="button" className={`fjRow${isOpen?' open':''}`} onClick={()=>setOpen(isOpen?-1:week.index)} aria-expanded={isOpen}>
            <span><ChevronDown aria-hidden="true"/>{short(week.from)} al {short(week.to)}</span>
            <span>{money(week.collections)}</span>
            <span>{money(week.newSales)}</span>
            <span>{money(-week.fixed)}</span>
            <span>{money(-week.ads)}</span>
            <span>{week.imports?money(-week.imports):'$\u00a00'}</span>
            <span className={week.net<0?'fjNeg':'fjPos'}>{money(week.net)}</span>
            <span className="fjBal">{money(week.balance)}</span>
          </button>
          {isOpen&&<div className="pnBreak fjBreak">
            <ol>
              {week.pagoNube.length>0&&<li><span>Pago Nube · {week.pagoNube.reduce((sum,item)=>sum+item.orders,0)} ventas</span><b>{money(week.pagoNube.reduce((sum,item)=>sum+item.amount,0))}</b></li>}
              {week.meli>0&&<li><span>Mercado Libre · {MELI.orders} en camino, se cobran al entregar</span><b>{money(week.meli)}</b></li>}
              <li><span>Margen de ventas nuevas al ritmo de hoy</span><b>{money(week.newSales)}</b></li>
              {week.fixedItems.map(item=><li key={item.name}><span>{item.name} · el {short(item.date)}</span><b>{money(-item.amount)}</b></li>)}
              <li><span>Herramientas y apps · repartido en el mes</span><b>{money(-week.spread)}</b></li>
              <li><span>Publicidad al ritmo de hoy</span><b>{money(-week.ads)}</b></li>
              {week.importItems.map(item=><li key={item.name}><span>{item.name} · el {short(item.date)}</span><b>{money(-item.amount)}</b></li>)}
              <li className="pnTotal"><span>Neto de la semana</span><b className={week.net<0?'fjNeg':''}>{money(week.net)}</b></li>
            </ol>
          </div>}
        </Fragment>;})}
      </div>
    </>}

    {tab==='sim'&&<div className="fjSim">
      <div className="fjPick"><span>Inversión en publicidad</span><div className="fjChips" role="group" aria-label="Cambio en publicidad">{ADS_STEPS.map(value=><button type="button" key={value} className={ads===value?'on':''} aria-pressed={ads===value} onClick={()=>setAds(value)}>{step(value)}</button>)}</div></div>
      <div className="fjPick"><span>Precios</span><div className="fjChips" role="group" aria-label="Cambio en precios">{PRICE_STEPS.map(value=><button type="button" key={value} className={price===value?'on':''} aria-pressed={price===value} onClick={()=>setPrice(value)}>{step(value)}</button>)}</div></div>
      <ul className="fjResult">
        <li><span>Facturación del mes</span><small>{money(sim.current.revenue)} →</small><b>{money(sim.scenario.revenue)}</b></li>
        <li><span>Ganancia del mes</span><small>{money(sim.current.profit)} →</small><b className={sim.scenario.profit<0?'fjNeg':''}>{money(sim.scenario.profit)}</b></li>
        <li><span>Punto de equilibrio</span><small>{money(sim.current.breakEven??0)} →</small><b>{sim.scenario.breakEven===null?'No hay':money(sim.scenario.breakEven)}</b></li>
        <li className="total"><span>Diferencia de ganancia</span><small/><b className={delta<0?'fjNeg':delta>0?'fjPos':''}>{delta>0?'+ ':''}{money(delta)}</b></li>
      </ul>
    </div>}
    <small className="pnNote">{tab==='weeks'?'*Lo que te dejan las ventas al ritmo de hoy, después de sus costos, suponiendo que reponés lo que vendés. Tocá una semana para ver qué entra y qué sale. ':tab==='sim'?`Supone que cada peso extra de publicidad vende como hoy ($\u00a0${ATTRIBUTED_ROAS.toLocaleString('es-AR',{minimumFractionDigits:2})} por peso, según tus plataformas; en la práctica suele rendir algo menos) y que con otro precio vendés las mismas unidades. `:'Proyección al ritmo de los últimos 14 días. '}Vista ilustrativa con datos de ejemplo.</small>
  </div>;
}
