'use client';

// Pantalla que se puede tocar de la página "Eventos especiales". Datos ilustrativos.
// La cuenta es la misma que hace el panel (lib/sales-events.ts): "días normales" es el promedio
// por día de las 4 semanas anteriores, salteando la semana previa, y la ganancia es antes de gastos fijos.
// "Navidad" copia la vista en vivo (components/panel/event-live.tsx) en el día 5 de 11, a las 18 h.
import './eventos-especiales.css';
import { useMemo, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

type Metrics={revenue:number;orders:number;beforeAds:number;ads:number};
type SalesEvent={id:string;name:string;range:string;days:number;baselineRange:string;afterRange:string;event:Metrics;baseline:Metrics;afterProfit:number};

const BASELINE_DAYS=28,AFTER_DAYS=7;
// Evento: ventas, órdenes, ganancia antes de publicidad e inversión. Base: las 4 semanas completas (28 días).
const EVENTS:SalesEvent[]=[
  {id:'cyber',name:'Cyber Monday 2026',range:'2 al 4 de noviembre',days:3,baselineRange:'28 sep al 25 oct',afterRange:'5 al 11 nov',
    event:{revenue:8250000,orders:205,beforeAds:2722500,ads:1350000},baseline:{revenue:30800000,orders:616,beforeAds:13860000,ads:5600000},afterProfit:1693300},
  {id:'madre',name:'Día de la Madre',range:'12 al 18 de octubre',days:7,baselineRange:'7 sep al 4 oct',afterRange:'19 al 25 oct',
    event:{revenue:10290000,orders:196,beforeAds:4425000,ads:1610000},baseline:{revenue:29400000,orders:588,beforeAds:13230000,ads:5320000},afterProfit:2293900},
  {id:'hotsale',name:'Hot Sale 2026',range:'11 al 13 de mayo',days:3,baselineRange:'6 abr al 3 may',afterRange:'14 al 20 may',
    event:{revenue:5610000,orders:148,beforeAds:1627000,ads:1180000},baseline:{revenue:23800000,orders:504,beforeAds:10234000,ads:4480000},afterProfit:1395000},
];

const money=(value:number)=>`$\u00a0${Math.round(value).toLocaleString('es-AR')}`;
const num=(value:number,digits=1)=>value.toLocaleString('es-AR',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const pct=(current:number,base:number)=>base?(current-base)/Math.abs(base)*100:0;
const signedPct=(value:number)=>`${value>0?'+':value<0?'−':''}${Math.abs(Math.round(value))} %`;

type Kind='money'|'count'|'percent'|'ratio';
type Row={key:string;label:string;event:number;normal:number;kind:Kind;neutral?:boolean;how:ReactNode};

function compare(item:SalesEvent) {
  const {event:e,baseline:b,days}=item,factor=days/BASELINE_DAYS;
  const normal={revenue:b.revenue*factor,orders:b.orders*factor,beforeAds:b.beforeAds*factor,ads:b.ads*factor};
  const profit=e.beforeAds-e.ads,normalProfit=normal.beforeAds-normal.ads,extra=profit-normalProfit;
  const margin=e.beforeAds/e.revenue*100,normalMargin=normal.beforeAds/normal.revenue*100;
  const roas=e.revenue/e.ads,normalRoas=normal.revenue/normal.ads;
  const daysLabel=`${days} días normales`;
  const perDay=(total:number,format:(value:number)=>string)=><>Promedio de {item.baselineRange}: {format(total)} en 28 días, o sea {format(total/BASELINE_DAYS)} por día. Por {days} días: <b>{format(total*factor)}</b>.</>;
  const rows:Row[]=[
    {key:'revenue',label:'Ventas',event:e.revenue,normal:normal.revenue,kind:'money',how:perDay(b.revenue,money)},
    {key:'orders',label:'Órdenes',event:e.orders,normal:normal.orders,kind:'count',how:perDay(b.orders,value=>num(value,value%1?1:0))},
    {key:'ticket',label:'Ticket promedio',event:e.revenue/e.orders,normal:normal.revenue/normal.orders,kind:'money',how:<>Ventas ÷ órdenes. En el evento: {money(e.revenue)} ÷ {e.orders} = <b>{money(e.revenue/e.orders)}</b>.</>},
    {key:'margin',label:'Margen antes de publicidad',event:margin,normal:normalMargin,kind:'percent',how:<>Lo que te queda después de producto, envío, comisión e impuestos, sobre las ventas. En el evento: {money(e.beforeAds)} ÷ {money(e.revenue)} = <b>{num(margin)} %</b>.</>},
    {key:'ads',label:'Publicidad',event:e.ads,normal:normal.ads,kind:'money',neutral:true,how:<>Lo que invertiste esos días en las cuentas que conectaste (Meta, Google, TikTok y Mercado Libre Ads). Normal: {money(b.ads)} en 28 días, <b>{money(normal.ads)}</b> por {days} días.</>},
    {key:'roas',label:'ROAS total (ventas ÷ publicidad)',event:roas,normal:normalRoas,kind:'ratio',how:<>Cuántos pesos vendiste por cada peso de publicidad: {money(e.revenue)} ÷ {money(e.ads)} = <b>{num(roas,2)}x</b>.</>},
    {key:'profit',label:'Ganancia antes de gastos fijos',event:profit,normal:normalProfit,kind:'money',how:<>Ganancia antes de publicidad menos publicidad: {money(e.beforeAds)} − {money(e.ads)} = <b>{money(profit)}</b>. Sin gastos fijos, porque esos se pagan igual haya evento o no.</>},
  ];

  // Igual que en el panel: manda la ganancia, no las ventas.
  const verdict=e.revenue<normal.revenue
    ?extra>0
      ?{tone:'g',word:'Dejó más plata',title:`Vendiste menos, pero ganaste ${money(extra)} más`,text:`Las ventas quedaron ${money(normal.revenue-e.revenue)} por debajo de ${daysLabel}, pero después de costos y publicidad te quedó más plata.`}
      :{tone:'r',word:'Vendió menos',title:`Ganaste ${money(Math.abs(extra))} menos que en días normales`,text:`Las ventas quedaron ${money(normal.revenue-e.revenue)} por debajo de ${daysLabel}.`}
    :extra>0
      ?{tone:'g',word:'Dejó más plata',title:`El evento dejó ${money(extra)} más de ganancia`,text:`Comparado con ${daysLabel}, después de costos y publicidad.`}
      :{tone:'a',word:'Más ventas, menos ganancia',title:'Vendiste más, pero no ganaste más',text:`Las ventas subieron, pero la ganancia quedó ${money(Math.abs(extra))} por debajo de ${daysLabel}: los descuentos, las cuotas o la publicidad se llevaron la diferencia.`};

  const afterNormal=normalProfit/days*AFTER_DAYS,afterChange=pct(item.afterProfit,afterNormal);
  const after=afterChange<=-15?{tone:'a',word:'Se adelantaron ventas',text:`La semana siguiente ganaste ${Math.round(Math.abs(afterChange))} % menos que una normal: parte de las ventas del evento se adelantaron.`}
    :afterChange>=15?{tone:'g',word:'Siguió vendiendo',text:`La semana siguiente ganaste ${Math.round(afterChange)} % más que una normal: el evento siguió empujando ventas.`}
    :{tone:'p',word:'Normal',text:'La semana siguiente fue parecida a una normal: el evento no se comió ventas futuras.'};

  const notes:string[]=[];
  if(normalMargin-margin>=5)notes.push(`El margen antes de publicidad bajó de ${Math.round(normalMargin)} % a ${Math.round(margin)} %: revisá descuentos y cuotas en los productos de menor margen.`);
  if(e.ads>normal.ads*1.5&&roas<normalRoas)notes.push('Invertiste bastante más en publicidad y cada peso trajo menos ventas que en días normales.');

  const salesUp=pct(e.revenue,normal.revenue),profitUp=pct(profit,normalProfit);
  const hurt=extra<=0
    ?<><b>Más ventas, menos plata:</b> vendiste {Math.round(salesUp)} % más que en {daysLabel}, pero ganaste {money(Math.abs(extra))} menos. El margen bajó de {Math.round(normalMargin)} % a {Math.round(margin)} %.</>
    :afterChange<=-15
      ?<><b>Ganó, pero menos de lo que parece:</b> las ventas subieron {Math.round(salesUp)} % y la ganancia, solo {Math.round(profitUp)} %. Y la semana siguiente ganaste {Math.round(Math.abs(afterChange))} % menos que una normal.</>
      :<><b>Este sí convino:</b> vendiste {Math.round(salesUp)} % más que en {daysLabel}, el margen casi no se movió y la semana siguiente siguió vendiendo.</>;
  return {rows,verdict,after,notes,extra,profit,normalProfit,normal,hurt,daysLabel};
}

function show(kind:Kind,value:number) {
  if(kind==='money')return money(value);
  if(kind==='count')return Math.round(value).toLocaleString('es-AR');
  if(kind==='percent')return `${num(value)} %`;
  return `${num(value,2)}x`;
}
function Change({row}:{row:Row}) {
  const change=row.kind==='percent'?row.event-row.normal:pct(row.event,row.normal);
  const label=row.kind==='percent'?`${change>0?'+':change<0?'−':''}${num(Math.abs(change))} puntos`:signedPct(change);
  const tone=Math.abs(change)<1?'p':row.neutral?'p':change>0?'g':'r';
  return <i className={`pnState ${tone}`}>{label}</i>;
}

// Ventas por hora, en miles: el día 5 del evento hasta las 18 h y un día normal completo ($ 1.100.000).
const TODAY=[40,19,9,6,5,10,22,41,66,88,104,118,124,110,108,121,131,138];
const NORMAL_DAY=[22,11,6,4,4,7,14,25,38,50,60,66,68,64,63,66,72,75,78,82,80,64,48,33];
const LIVE={goal:20000000,sold:8900000,beforeAds:2848000,ads:1180000,budget:2600000,day:5,days:11};
const sum=(values:number[])=>values.reduce((total,value)=>total+value,0);

// El evento mientras pasa: contra la meta, por hora, la publicidad y el stock.
function LiveView() {
  const [hour,setHour]=useState(TODAY.length-1);
  const passed=LIVE.day-1+sum(NORMAL_DAY.slice(0,TODAY.length))/sum(NORMAL_DAY),planned=LIVE.goal*passed/LIVE.days,closing=LIVE.sold/passed*LIVE.days;
  const share=LIVE.sold/LIVE.goal*100,time=(LIVE.day-1+TODAY.length/24)/LIVE.days*100,spent=LIVE.ads/LIVE.budget*100,last=TODAY.length-1,max=Math.max(...TODAY,...NORMAL_DAY);
  return <div className="eeLive">
    <div className="eeLiveHead"><i className="eeDot">EN VIVO</i><b>Navidad 2026 · día {LIVE.day} de {LIVE.days}</b><span>se actualiza solo cada minuto</span></div>
    <div className="eeSold"><div><small>Vendido en el evento</small><b>{money(LIVE.sold)}</b></div><div><small>Meta: {money(LIVE.goal)}</small><strong>Vas {money(LIVE.sold-planned)} arriba de lo planeado</strong></div></div>
    <div className="eeGoal" role="img" aria-label={`${Math.round(share)} % de la meta`}><i style={{width:`${share}%`}}/><s style={{left:`${passed/LIVE.days*100}%`}}/></div>
    <p className="eeSmall">{Math.round(share)} % de la meta. La rayita es lo planeado a esta hora. Si seguís así cerrás en <b>{money(Math.round(closing/1000)*1000)}</b> (llegás).</p>
    <div className="eeMinis">
      <div><small>Ganancia del evento</small><b>{money(LIVE.beforeAds-LIVE.ads)}</b><span>Después de costos y publicidad</span></div>
      <div><small>Órdenes de hoy</small><b>30</b><span>Ticket de {money(sum(TODAY)*1000/30)}</span></div>
      <div><small>Última hora ({last} a {last+1} h)</small><b>{money(TODAY[last]*1000)}</b><span>{num(TODAY[last]/NORMAL_DAY[last])} veces esa hora en un día normal</span></div>
      <div><small>Publicidad del evento</small><b>{money(LIVE.ads)}</b><span>Rinde {num(LIVE.sold/LIVE.ads,2)}x · necesitás {num(LIVE.sold/LIVE.beforeAds,2)}x</span></div>
    </div>
    <div className="eeBox"><b>Ventas por hora</b>
      <div className="eeHours" role="group" aria-label="Ventas de hoy por hora">{NORMAL_DAY.map((normal,index)=><button type="button" key={index} className={hour===index?'on':''} aria-label={`${index} a ${index+1} h`} aria-pressed={hour===index} onClick={()=>setHour(index)}><i style={{height:`${(TODAY[index]||0)/max*100}%`}}/><s style={{bottom:`${normal/max*100}%`}}/></button>)}</div>
      <p className="eeSmall"><b>{hour} a {hour+1} h:</b> {hour<TODAY.length?`vendiste ${money(TODAY[hour]*1000)}`:'todavía no pasó'}. Un día normal a esa hora: {money(NORMAL_DAY[hour]*1000)}.</p>
    </div>
    <div className="eeTwo">
      <div className="eeBox"><b>Ritmo de la publicidad</b><div className="eeGoal"><i style={{width:`${spent}%`}}/><s style={{left:`${time}%`}}/></div><p className="eeSmall">Gastado {money(LIVE.ads)} ({Math.round(spent)} % del presupuesto). Pasó el {Math.round(time)} % del evento. Vas al ritmo del presupuesto.</p></div>
      <div className="eeBox warn"><b>Kit hidratación se agota mañana</b><p className="eeSmall">Te quedan 24 unidades y vendés unas 1,2 por hora. Reponé o bajá la publicidad de ese producto.</p></div>
    </div>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo: tocá una hora para compararla con un día normal.</small>
  </div>;
}

export default function SalesEventsDemo() {
  const [selected,setSelected]=useState('hotsale');
  const [open,setOpen]=useState('profit');
  const item=EVENTS.find(entry=>entry.id===selected)||EVENTS[0];
  const result=useMemo(()=>compare(item),[item]);
  const maxSales=Math.max(item.event.revenue,result.normal.revenue),maxProfit=Math.max(result.profit,result.normalProfit);
  const bars:[string,[string,number,number,boolean][]][]=[
    ['Ventas',[['Evento',item.event.revenue,maxSales,true],[result.daysLabel,result.normal.revenue,maxSales,false]]],
    ['Ganancia antes de gastos fijos',[['Evento',result.profit,maxProfit,true],[result.daysLabel,result.normalProfit,maxProfit,false]]],
  ];
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Eventos</b><span>{selected==='navidad'?'En curso':'Comparados con días normales'}</span>
      <div className="pnSeg eeSeg" role="group" aria-label="Elegí un evento"><button type="button" className={selected==='navidad'?'on':''} aria-pressed={selected==='navidad'} onClick={()=>setSelected('navidad')}>Navidad · en vivo</button>{EVENTS.map(entry=><button type="button" key={entry.id} className={entry.id===selected?'on':''} aria-pressed={entry.id===selected} onClick={()=>{setSelected(entry.id);setOpen('profit');}}>{entry.name.replace(' 2026','')}</button>)}</div>
    </div>
    {selected==='navidad'?<LiveView/>:<>
    <p className="pnHurt">{result.hurt}</p>
    <div className="eeTop">
      <div className={`eeVerdict ${result.verdict.tone}`}>
        <small>{item.name} · {item.range} ({item.days} días)</small>
        <i className={`pnState ${result.verdict.tone}`}>{result.verdict.word}</i>
        <b>{result.verdict.title}</b>
        <p>{result.verdict.text}</p>
      </div>
      <div className="eeBars" role="group" aria-label="Evento contra días normales">
        {bars.map(([title,rows])=><div key={title}><b>{title}</b>{rows.map(([label,value,max,isEvent])=><div key={label} className="eeBar"><span>{label}</span><div><i className={isEvent?'ev':''} style={{width:`${Math.max(4,value/max*100)}%`}}/></div><b>{money(value)}</b></div>)}</div>)}
      </div>
    </div>
    <div className="eeTable" role="group" aria-label="Evento contra días normales, métrica por métrica">
      <div className="eeRow eeHead" aria-hidden="true"><span>Métrica</span><span>Evento</span><span>{result.daysLabel}</span><span>Diferencia</span></div>
      {result.rows.map(row=><div key={row.key}>
        <button type="button" className={`eeRow${open===row.key?' open':''}`} onClick={()=>setOpen(open===row.key?'':row.key)} aria-expanded={open===row.key}>
          <span className="pnName"><ChevronDown aria-hidden="true"/><b>{row.label}</b></span>
          <span className={row.key==='profit'?'pnStrong':''}>{show(row.kind,row.event)}</span>
          <span>{show(row.kind,row.normal)}</span>
          <span><Change row={row}/></span>
        </button>
        {open===row.key&&<div className="pnBreak"><p>{row.how}</p></div>}
      </div>)}
    </div>
    <div className="eeNext">
      <b>Para el próximo</b>
      <ul>
        <li><i className={`pnState ${result.after.tone}`}>{result.after.word}</i><span><b>Semana siguiente ({item.afterRange}):</b> {result.after.text}</span></li>
        {result.notes.map(note=><li key={note}><i className="pnState a">Revisar</i><span>{note}</span></li>)}
      </ul>
    </div>
    <small className="pnNote">Días normales: promedio por día de {item.baselineRange}, salteando la semana previa al evento. Vista ilustrativa con datos de ejemplo: elegí un evento y tocá una fila para ver la cuenta.</small>
    </>}
  </div>;
}
