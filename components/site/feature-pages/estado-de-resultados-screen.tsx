'use client';

// Pantalla que se puede tocar de la página "Estado de resultados". Datos ilustrativos.
// Mismas líneas y vistas que el panel (components/panel/income-statement.tsx, statement-story.tsx y
// statement-year.tsx; lib/income-statement.ts): «Un mes» contra el anterior y «Mes a mes».
import { useState } from 'react';
import { ChevronDown, Download, Printer } from 'lucide-react';
import './estado-de-resultados.css';

type Part=[string,number];
type Month={key:string;name:string;orders:number;revenue:number;productCost:number;shipping:number;commissions:number;taxes:number;ads:Part[];fixed:Part[]};
const fixedOf=(salaries:number):Part[]=>[['Sueldos',salaries],['Alquiler del depósito',650000],['Contador',120000],['Herramientas y apps',130000]];
const adsOf=(meta:number,google:number,meli:number,tiktok:number):Part[]=>[['Meta Ads',meta],['Google Ads',google],['Mercado Libre Product Ads',meli],['TikTok Ads',tiktok]];
const MONTHS:Month[]=[
  {key:'ago',name:'Agosto',orders:362,revenue:12410000,productCost:4219400,shipping:1191400,commissions:831500,taxes:372300,ads:adsOf(1250000,420000,250000,130000),fixed:fixedOf(900000)},
  {key:'sep',name:'Septiembre',orders:351,revenue:11980000,productCost:4073200,shipping:1138100,commissions:802700,taxes:359400,ads:adsOf(1120000,390000,230000,120000),fixed:fixedOf(900000)},
  {key:'oct',name:'Octubre',orders:389,revenue:13540000,productCost:4468200,shipping:1245700,commissions:920700,taxes:406200,ads:adsOf(1340000,470000,270000,140000),fixed:fixedOf(1050000)},
  {key:'nov',name:'Noviembre',orders:412,revenue:14620000,productCost:4970800,shipping:1316000,commissions:1023400,taxes:438600,ads:adsOf(1980000,610000,301000,210000),fixed:fixedOf(1050000)},
];
const sum=(parts:Part[])=>parts.reduce((total,[,value])=>total+value,0);
// Reparte un renglón entre canales o procesadores: el último se lleva el redondeo, así la suma cierra.
function split(total:number,names:string[],shares:number[]):Part[] {
  const parts=names.map((name,index):Part=>[name,Math.round(total*(shares[index]||0)/100)*100]);
  parts[parts.length-1][1]=total-sum(parts.slice(0,-1));
  return parts;
}
const CHANNELS=['Tiendanube','Mercado Libre','Shopify'],PROCESSORS=['Mercado Libre','Pago Nube','Mercado Pago'];

type Kind='income'|'cost'|'subtotal'|'total';
type Line={key:string;label:string;amount:number;kind:Kind;help:string;parts?:Part[]};
function linesOf(m:Month):Line[] {
  const ads=sum(m.ads),fixed=sum(m.fixed),gross=m.revenue-m.productCost,beforeAds=gross-m.shipping-m.commissions-m.taxes,contribution=beforeAds-ads;
  return [
    {key:'revenue',label:'Facturación',amount:m.revenue,kind:'income',help:'Lo que vendiste y te pagaron. Las ventas sin cobrar o canceladas no suman.',parts:split(m.revenue,CHANNELS,[.58,.3])},
    {key:'productCost',label:'Costo de productos',amount:-m.productCost,kind:'cost',help:'Cada venta usa el costo que valía ese día.',parts:split(m.productCost,CHANNELS,[.56,.32])},
    {key:'gross',label:'Margen bruto',amount:gross,kind:'subtotal',help:'Lo que queda después de pagar los productos.'},
    {key:'shipping',label:'Envíos',amount:-m.shipping,kind:'cost',help:'Los envíos que pagaste vos.',parts:split(m.shipping,CHANNELS,[.45,.43])},
    {key:'commissions',label:'Comisiones de plataforma y de pago',amount:-m.commissions,kind:'cost',help:'Separadas por quién te las cobró. Si algo es una estimación, lo ves marcado.',parts:split(m.commissions,PROCESSORS,[.55,.27])},
    {key:'taxes',label:'Impuestos',amount:-m.taxes,kind:'cost',help:'El porcentaje que cargaste sobre cada venta, por ejemplo Ingresos Brutos.'},
    {key:'beforeAds',label:'Margen antes de publicidad',amount:beforeAds,kind:'subtotal',help:'Lo que dejan las ventas antes de invertir en publicidad.'},
    {key:'ads',label:'Publicidad',amount:-ads,kind:'cost',help:'Lo que gastaste en cada plataforma.',parts:m.ads},
    {key:'contribution',label:'Margen de contribución',amount:contribution,kind:'subtotal',help:'Lo que queda después de la publicidad para pagar los costos fijos.'},
    {key:'fixed',label:'Costos fijos',amount:-fixed,kind:'cost',help:'Los gastos del mes que cargaste, uno por uno.',parts:m.fixed},
    {key:'net',label:'Resultado neto',amount:contribution-fixed,kind:'total',help:'Tu ganancia, después de restar todo.'},
  ];
}
const money=(value:number)=>`${value<0?'−\u00a0':''}$\u00a0${Math.abs(Math.round(value)).toLocaleString('es-AR')}`;
const pct=(value:number)=>`${value<0?'−\u00a0':''}${Math.abs(value*100).toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})} %`;
// % de facturación como en el panel: los costos en positivo (cuánto se llevan), los márgenes con su signo.
const share=(line:Line,revenue:number)=>(line.kind==='cost'?Math.abs(line.amount):line.amount)/revenue;
const netOf=(month:Month)=>linesOf(month).at(-1)!.amount;
const COSTS:Record<string,[string,boolean]>={productCost:['los productos',true],shipping:['los envíos',true],commissions:['las comisiones',true],taxes:['los impuestos',true],ads:['la publicidad',false],fixed:['los costos fijos',true]};

function Story({current,previous}:{current:Month;previous:Month}) {
  const now=linesOf(current),before=linesOf(previous),sold=current.revenue-previous.revenue,net=netOf(current),old=netOf(previous);
  const moved=now.filter(line=>line.kind==='cost').map(line=>({key:line.key,to:-line.amount,from:-before.find(item=>item.key===line.key)!.amount})).sort((a,b)=>Math.abs(b.to-b.from)-Math.abs(a.to-a.from))[0];
  const [name,many]=COSTS[moved.key],up=moved.to>moved.from,verb=up?(many?'subieron':'subió'):(many?'bajaron':'bajó');
  return <div className={`erStory ${net<old?'down':'up'}`}>
    <small>QUÉ CAMBIÓ</small>
    <h4>Vendiste {money(Math.abs(sold))} {sold>=0?'más':'menos'} que en {previous.name.toLowerCase()}</h4>
    <p><b>Ganaste {money(Math.abs(net-old))} {net<old?'menos':'más'}.</b> El costo que más cambió: {name} {verb} {money(Math.abs(moved.to-moved.from))} (de {money(moved.from)} a {money(moved.to)}).</p>
    <p>Te quedó el {pct(net/current.revenue)} de lo que vendiste; antes, el {pct(old/previous.revenue)}.</p>
  </div>;
}

function OneMonth({index}:{index:number}) {
  const [open,setOpen]=useState('ads'),current=MONTHS[index],previous=index?MONTHS[index-1]:null;
  const before=new Map(previous?linesOf(previous).map(line=>[line.key,line.amount]):[]);
  return <>
    {previous?<Story current={current} previous={previous}/>:<p className="erMsg">Es el primer mes con ventas de este ejemplo: todavía no hay con qué compararlo.</p>}
    <div className="erTable" role="group" aria-label={`Estado de resultados de ejemplo, ${current.name}`}>
      <div className="erRow erHead"><span>Concepto</span><span>% de facturación</span><span>{current.name}</span><span>{previous?.name||''}</span><span>{previous?'Cambio':''}</span></div>
      {linesOf(current).map(line=>{const isOpen=open===line.key,diff=line.amount-(before.get(line.key)??line.amount);return <div key={line.key}>
        <button type="button" className={`erRow ${line.kind}${isOpen?' open':''}`} onClick={()=>setOpen(isOpen?'':line.key)} aria-expanded={isOpen}>
          <span><ChevronDown aria-hidden="true"/>{line.label}</span>
          <span>{pct(share(line,current.revenue))}</span>
          <span>{money(line.amount)}</span>
          <span className="erPrev">{previous?money(before.get(line.key)??0):'—'}</span>
          <span className={diff>0?'erUp':diff<0?'erDown':'erPrev'}>{previous?`${diff>0?'+\u00a0':''}${money(diff)}`:'—'}</span>
        </button>
        {isOpen&&<div className="erHelp"><p>{line.help}</p>{line.parts&&<ul>{line.parts.map(([name,value])=><li key={name}><span>{name}</span><small>{pct(value/current.revenue)}</small><b>{money(line.amount<0?-value:value)}</b></li>)}</ul>}</div>}
      </div>;})}
    </div>
  </>;
}

function MonthByMonth({onOpen}:{onOpen:(index:number)=>void}) {
  const months=MONTHS.map(linesOf),sold=MONTHS.reduce((total,month)=>total+month.revenue,0),nets=MONTHS.map(netOf),net=nets.reduce((total,value)=>total+value,0),best=nets.indexOf(Math.max(...nets));
  return <>
    <div className="erStory up"><small>EL TOTAL</small><h4>Vendiste {money(sold)} y te quedaron {money(net)}</h4><p>Te quedó el {pct(net/sold)} de lo que vendiste. Tu mejor mes fue {MONTHS[best].name.toLowerCase()}: ganaste {money(nets[best])}.</p></div>
    <div className="erChart"><b>Ganancia de cada mes</b><small>Tocá un mes para ver su detalle</small><div>{MONTHS.map((month,index)=><button type="button" key={month.key} onClick={()=>onOpen(index)} aria-label={`${month.name}: ${money(nets[index])}`}><span aria-hidden="true"><i style={{height:`${nets[index]/nets[best]*100}%`}}/></span><b>{money(nets[index])}</b><small>{month.key}</small></button>)}</div></div>
    <div className="erWide" role="group" tabIndex={0} aria-label="Todos los renglones, mes a mes"><div>
      <div className="erYear erHead"><span>Concepto</span>{MONTHS.map(month=><span key={month.key}>{month.key}</span>)}<span>Total</span></div>
      {months[0].map((line,index)=><div key={line.key} className={`erYear ${line.kind}`}><span>{line.label}</span>{months.map((lines,position)=><span key={MONTHS[position].key}>{money(lines[index].amount)}</span>)}<span>{money(months.reduce((total,lines)=>total+lines[index].amount,0))}</span></div>)}
    </div></div>
  </>;
}

export default function EstadoDeResultadosDemo() {
  const [mode,setMode]=useState<'month'|'year'>('month'),[index,setIndex]=useState(3),[message,setMessage]=useState('');
  const current=MONTHS[index];
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Estado de resultados</b><span>{mode==='month'?`${current.name} 2026 · ${current.orders} ventas`:'agosto a noviembre 2026'}</span>
      <div className="pnSeg" role="group" aria-label="Qué querés ver">{([['month','Un mes'],['year','Mes a mes']] as const).map(([key,label])=><button type="button" key={key} aria-pressed={mode===key} className={mode===key?'on':''} onClick={()=>{setMode(key);setMessage('');}}>{label}</button>)}</div>
    </div>
    <div className="erTools">
      {mode==='month'&&<div className="erMonths" role="group" aria-label="Mes elegido">{MONTHS.map((month,position)=><button type="button" key={month.key} className={index===position?'on':''} aria-pressed={index===position} onClick={()=>{setIndex(position);setMessage('');}}>{month.name}</button>)}</div>}
      <button type="button" className="erBtn first" onClick={()=>setMessage('En tu panel, este botón descarga un Excel (.xlsx) con cuatro hojas: el mes, el detalle de cada renglón, los canales por separado y los últimos 12 meses.')}><Download aria-hidden="true"/>Descargar Excel</button>
      <button type="button" className="erBtn" onClick={()=>setMessage('En tu panel, este botón abre una hoja limpia para imprimir o guardar como PDF y mandarle a tu contador.')}><Printer aria-hidden="true"/>Descargar PDF</button>
    </div>
    <div role="status">{message&&<p className="erMsg">{message}</p>}</div>
    {mode==='month'?<OneMonth key={current.key} index={index}/>:<MonthByMonth onOpen={position=>{setIndex(position);setMode('month');}}/>}
    <small className="pnNote">Vista ilustrativa con datos de ejemplo. {mode==='month'?'Tocá cualquier renglón para ver de dónde sale.':'Tocá un mes para abrirlo.'}</small>
  </div>;
}
