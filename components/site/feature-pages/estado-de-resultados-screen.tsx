'use client';

// Pantalla que se puede tocar de la página "Estado de resultados". Datos ilustrativos.
// Mismas líneas que el panel (lib/income-statement.ts): cada mes con su % de facturación y el mes anterior.
import { useState } from 'react';
import { ChevronDown, Download, Printer } from 'lucide-react';
import './estado-de-resultados.css';

type Month={key:string;name:string;orders:number;revenue:number;productCost:number;shipping:number;commissions:number;taxes:number;ads:number;fixed:number};
const MONTHS:Month[]=[
  {key:'2026-08',name:'Agosto',orders:362,revenue:12410000,productCost:4219400,shipping:1191400,commissions:831500,taxes:372300,ads:2050000,fixed:1800000},
  {key:'2026-09',name:'Septiembre',orders:351,revenue:11980000,productCost:4073200,shipping:1138100,commissions:802700,taxes:359400,ads:1860000,fixed:1800000},
  {key:'2026-10',name:'Octubre',orders:389,revenue:13540000,productCost:4468200,shipping:1245700,commissions:920700,taxes:406200,ads:2220000,fixed:1950000},
  {key:'2026-11',name:'Noviembre',orders:412,revenue:14620000,productCost:4970800,shipping:1316000,commissions:1023400,taxes:438600,ads:3101000,fixed:1950000},
];
type Kind='income'|'cost'|'subtotal'|'total';
type Line={key:string;label:string;amount:number;kind:Kind;help:string};
function linesOf(m:Month):Line[] {
  const gross=m.revenue-m.productCost,beforeAds=gross-m.shipping-m.commissions-m.taxes,contribution=beforeAds-m.ads;
  return [
    {key:'revenue',label:'Facturación',amount:m.revenue,kind:'income',help:'Lo que cobraste en el mes en tus canales conectados. Las ventas sin cobrar, canceladas o reembolsadas no suman. Si registraste la pérdida de un reembolso, aparece en su propio renglón.'},
    {key:'productCost',label:'Costo de productos',amount:-m.productCost,kind:'cost',help:'El costo de cada unidad vendida: el que cargaste una vez por producto o el que trae tu tienda.'},
    {key:'gross',label:'Margen bruto',amount:gross,kind:'subtotal',help:'Facturación menos lo que te costó la mercadería que vendiste.'},
    {key:'shipping',label:'Envíos',amount:-m.shipping,kind:'cost',help:'El envío que informa cada orden. Si tu tienda no lo informa, el envío promedio que configuraste.'},
    {key:'commissions',label:'Comisiones de plataforma y de pago',amount:-m.commissions,kind:'cost',help:'Mercado Libre, Pago Nube y otros medios de pago: lo que informa cada plataforma o la regla que cargaste.'},
    {key:'taxes',label:'Impuestos',amount:-m.taxes,kind:'cost',help:'El porcentaje que configuraste sobre cada venta, por ejemplo Ingresos Brutos.'},
    {key:'beforeAds',label:'Margen antes de publicidad',amount:beforeAds,kind:'subtotal',help:'Lo que dejan tus ventas después de todos sus costos, antes de pagar anuncios.'},
    {key:'ads',label:'Publicidad',amount:-m.ads,kind:'cost',help:'Lo invertido en tus cuentas conectadas: Meta, Google, TikTok y Product Ads de Mercado Libre, cuando la cuenta está en la misma moneda que tu tienda.'},
    {key:'contribution',label:'Margen de contribución',amount:contribution,kind:'subtotal',help:'Lo que te queda para pagar los gastos fijos del negocio.'},
    {key:'fixed',label:'Costos fijos',amount:-m.fixed,kind:'cost',help:'Alquiler, sueldos, contador, herramientas: los gastos mensuales que cargaste en Configuración.'},
    {key:'net',label:'Resultado neto',amount:contribution-m.fixed,kind:'total',help:'Lo que te quedó en el mes. Es el mismo número que la ganancia del panel para ese mes.'},
  ];
}
const money=(value:number)=>`${value<0?'−\u00a0':''}$\u00a0${Math.abs(Math.round(value)).toLocaleString('es-AR')}`;
const pct=(value:number)=>`${value<0?'−\u00a0':''}${Math.abs(value*100).toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})} %`;
// % de facturación como en el panel: los costos en positivo (cuánto se llevan), los márgenes con su signo.
const share=(line:Line,revenue:number)=>(line.kind==='cost'?Math.abs(line.amount):line.amount)/revenue;

// Lectura del mes: cuánto cambió la facturación, el resultado y el costo que más se movió.
function reading(current:Month,previous:Month) {
  const now=linesOf(current),before=linesOf(previous);
  const net=(lines:Line[])=>lines[lines.length-1].amount;
  const revenue=current.revenue/previous.revenue-1,result=(net(now)-net(before))/Math.abs(net(before));
  const moved=now.filter(line=>line.kind==='cost').map(line=>{const old=before.find(item=>item.key===line.key)!;return {label:line.label.toLowerCase(),from:share(old,previous.revenue),to:share(line,current.revenue)};}).sort((a,b)=>Math.abs(b.to-b.from)-Math.abs(a.to-a.from))[0];
  return <><b>{current.name}: facturaste {pct(Math.abs(revenue))} {revenue>=0?'más':'menos'} que en {previous.name.toLowerCase()} y tu resultado neto {result>=0?'subió':'bajó'} {pct(Math.abs(result))}.</b> Lo que más cambió: {moved.label}, que pasó de {pct(moved.from)} a {pct(moved.to)} de lo que facturaste.</>;
}

export default function EstadoDeResultadosDemo() {
  const [index,setIndex]=useState(3);
  const [open,setOpen]=useState('ads');
  const [message,setMessage]=useState('');
  const current=MONTHS[index],previous=MONTHS[index-1];
  const lines=linesOf(current),previousLines=new Map(linesOf(previous).map(line=>[line.key,line.amount]));
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Estado de resultados</b><span>{current.name} 2026</span>
      <div className="pnSeg" role="tablist" aria-label="Mes">{MONTHS.slice(1).map((month,position)=><button type="button" role="tab" aria-selected={index===position+1} key={month.key} className={index===position+1?'on':''} onClick={()=>{setIndex(position+1);setMessage('');}}>{month.name}</button>)}</div>
    </div>
    <div className="erTools">
      <span>{current.orders} órdenes · comparado con {previous.name.toLowerCase()}</span>
      <button type="button" className="erBtn" onClick={()=>setMessage(`En tu panel, este botón descarga el estado de resultados de ${current.name.toLowerCase()} en Excel (.csv), con el detalle por canal.`)}><Download aria-hidden="true"/>Excel</button>
      <button type="button" className="erBtn" onClick={()=>setMessage('En tu panel, este botón abre una hoja limpia para imprimir o guardar como PDF y mandarle a tu contador.')}><Printer aria-hidden="true"/>PDF</button>
    </div>
    <div role="status">{message&&<p className="erMsg">{message}</p>}</div>
    <p className="pnHurt">{reading(current,previous)}</p>
    <div className="erTable" role="group" aria-label={`Estado de resultados de ejemplo, ${current.name}`}>
      <div className="erRow erHead"><span>Concepto</span><span>% de factur.</span><span>{current.name}</span><span>{previous.name}</span></div>
      {lines.map(line=>{const isOpen=open===line.key;return <div key={line.key}>
        <button type="button" className={`erRow ${line.kind}${isOpen?' open':''}`} onClick={()=>setOpen(isOpen?'':line.key)} aria-expanded={isOpen}>
          <span><ChevronDown aria-hidden="true"/>{line.label}</span>
          <span>{pct(share(line,current.revenue))}</span>
          <span>{money(line.amount)}</span>
          <span className="erPrev">{money(previousLines.get(line.key)??0)}</span>
        </button>
        {isOpen&&<p className="erHelp">{line.help}</p>}
      </div>;})}
    </div>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo. Elegí un mes y tocá cualquier renglón para ver de dónde sale.</small>
  </div>;
}
