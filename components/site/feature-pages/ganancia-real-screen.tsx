'use client';

// Pantalla que se puede tocar de la página "Ganancia real". Datos ilustrativos. Sigue a la sección Órdenes
// del panel (app/panel/sections/orders.tsx, components/panel/order-detail.tsx y lib/order-list.ts): lo que dejó
// cada venta antes de publicidad, su parte de publicidad (repartida de cuatro maneras, el total no cambia) y la
// ganancia final. Los gastos fijos se restan una sola vez del total del mes.
import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import './ganancia-real.css';

type Channel='Tiendanube'|'Mercado Libre'|'Shopify';
type Split='dia'|'igual'|'proporcional'|'anuncio';
type Order={id:string;day:number;channel:Channel;payment:string;installments?:number;arrived?:string;byDay:number;byAd:number;items:string;total:number;product:number;productMissing?:boolean;shipping:number;shippingNote?:string;commission:number;commissionNote?:string;commissionOf:string;taxes:number};
// byDay: lo gastado ese día, repartido entre las ventas de ese día que pudieron venir de un anuncio.
// byAd: publicidad que carga la venta con «Solo a las que llegaron por un anuncio». Noviembre: Meta $ 1.980.000 en
// 165 ventas, Google $ 610.000 en 61, TikTok $ 210.000 en 15 y Mercado Ads $ 301.000 en 140 ventas de Mercado Libre.
const ORDERS:Order[]=[
  {id:'10482',day:14,channel:'Tiendanube',payment:'Pago Nube',arrived:'Anuncio de Meta',byDay:9240,byAd:12000,items:'Sérum vitamina C + Crema niacinamida',total:46300,product:16000,shipping:3900,commission:2180,commissionOf:'Pago Nube',taxes:1389},
  {id:'10495',day:18,channel:'Tiendanube',payment:'Pago Nube',installments:6,arrived:'Anuncio de Google',byDay:8610,byAd:10000,items:'Agua micelar 400 ml',total:9900,product:5200,shipping:5400,commission:1830,commissionOf:'Pago Nube',taxes:297},
  {id:'4398',day:19,channel:'Mercado Libre',payment:'Mercado Pago',byDay:2480,byAd:2150,items:'Protector solar FPS 50 ×2',total:29800,product:14600,shipping:4300,commission:4470,commissionOf:'Mercado Libre',taxes:894},
  {id:'1187',day:20,channel:'Shopify',payment:'Mercado Pago',byDay:8900,byAd:0,items:'Kit hidratación',total:38900,product:0,productMissing:true,shipping:3500,shippingNote:'tu costo promedio',commission:1556,commissionNote:'el porcentaje que cargaste: 4 %',commissionOf:'Mercado Pago',taxes:1167},
  {id:'10511',day:22,channel:'Tiendanube',payment:'Pago Nube',arrived:'Anuncio de TikTok',byDay:10350,byAd:14000,items:'Crema niacinamida',total:21500,product:6800,shipping:3900,commission:1090,commissionNote:'estimada: falta que Tiendanube informe la real',commissionOf:'Pago Nube',taxes:645},
  {id:'10514',day:23,channel:'Tiendanube',payment:'Transferencia',arrived:'Ya te había comprado',byDay:0,byAd:0,items:'Sérum vitamina C ×2',total:44640,product:18400,shipping:0,shippingNote:'lo retiró en el local',commission:0,commissionOf:'transferencia',taxes:1339},
];
// Resumen de noviembre (412 ventas). Mismos números que el estado de resultados de ejemplo.
const MONTH={revenue:14620000,productCost:4970800,shipping:1316000,commissions:1023400,taxes:438600,ads:3101000,fixed:1950000,orders:412,complete:398};
const BEFORE_ADS=MONTH.revenue-MONTH.productCost-MONTH.shipping-MONTH.commissions-MONTH.taxes,NET=BEFORE_ADS-MONTH.ads-MONTH.fixed;
const VIEWS=[['todas','Todas'],['pierden','Perdieron plata'],['falta','Les falta un dato']] as const;
const SORTS=[['recientes','Más nuevas'],['mayor','Las que más dejaron'],['menor','Las que menos dejaron'],['venta','Venta más alta']] as const;
const SPLITS:[Split,string][]=[['dia','Según el día'],['igual','Igual para todas'],['proporcional','Según el precio'],['anuncio','Solo a las que llegaron por un anuncio']];
const SPLIT_HELP:Record<Split,string>={
  dia:'Lo que gastaste cada día va a las ventas de ese día que pudieron venir de un anuncio.',
  igual:'Cada venta carga lo mismo.',
  proporcional:'Una venta más cara carga más que una barata.',
  anuncio:'Lo que gastaste en cada plataforma va a las ventas que trajo.',
};

const money=(value:number)=>`${Math.round(value)<0?'−\u00a0':''}$\u00a0${Math.abs(Math.round(value)).toLocaleString('es-AR')}`;
const pct=(value:number)=>`${value.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})} %`;
const costsOf=(order:Order)=>order.product+order.shipping+order.commission+order.taxes;
const beforeOf=(order:Order)=>order.total-costsOf(order);
const adsOf=(order:Order,split:Split)=>split==='dia'?order.byDay:split==='anuncio'?order.byAd:Math.round(split==='igual'?MONTH.ads/MONTH.orders:order.total*MONTH.ads/MONTH.revenue);
const finalOf=(order:Order,split:Split)=>beforeOf(order)-adsOf(order,split);

// Cascada: cada costo se dibuja donde termina el anterior, como el «Desglose de rentabilidad» del inicio del panel.
type FallRow={label:string;amount:number;start:number;width:number;color:string;kind:'income'|'cost'|'sub'|'total';note?:string};
function buildFall():FallRow[] {
  const rows:FallRow[]=[{label:'Facturación',amount:MONTH.revenue,start:0,width:1,color:'#3b8cff',kind:'income',note:`${MONTH.orders} ventas cobradas`}];
  let left=MONTH.revenue;
  const cost=(label:string,amount:number,color:string,note?:string)=>{left-=amount;rows.push({label,amount:-amount,start:left/MONTH.revenue,width:amount/MONTH.revenue,color,kind:'cost',note});};
  const sub=(label:string,kind:'sub'|'total',color:string)=>rows.push({label,amount:left,start:0,width:Math.max(0,left)/MONTH.revenue,color,kind});
  cost('Productos',MONTH.productCost,'#ff6678');cost('Envíos',MONTH.shipping,'#ff6678');cost('Comisiones',MONTH.commissions,'#ff6678');cost('Impuestos',MONTH.taxes,'#ff6678');
  sub('Ganancia antes de publicidad','sub','#21d4c2');
  cost('Publicidad',MONTH.ads,'#ff6fae','Meta, Google, TikTok y Mercado Libre');cost('Gastos fijos',MONTH.fixed,'#f5c451','alquiler, sueldos, apps');
  sub('Ganancia del mes','total','#32d583');
  return rows;
}
const FALL=buildFall();

function Detail({order,split}:{order:Order;split:Split}) {
  const before=beforeOf(order),ads=adsOf(order,split),final=before-ads,per100=final/order.total*100;
  return <div className="pnBreak grBreak">
    <div className="grHead"><small>{order.productMissing?'Te quedó, por ahora':'Te quedó'}</small><b className={final<0?'grNeg':'grPos'}>{money(final)}</b><span>{order.productMissing?'Falta el costo del Kit hidratación. Cuando lo cargues, este número baja.':final<0?`Por cada $\u00a0100 que pagó tu cliente, perdiste $\u00a0${Math.round(-per100)}.`:`De cada $\u00a0100 que pagó tu cliente, te quedaron $\u00a0${Math.round(per100)}.`}</span></div>
    <ol>
      <li><span>Venta</span><b>{money(order.total)}</b></li>
      <li><span>Productos</span><b className={order.productMissing?'grMiss':''}>{order.productMissing?'Falta el costo':money(-order.product)}</b></li>
      <li><span>Envío{order.shippingNote&&<small>{order.shippingNote}</small>}</span><b>{money(-order.shipping)}</b></li>
      <li><span>Comisión de {order.commissionOf}{order.commissionNote&&<small>{order.commissionNote}</small>}</span><b>{money(-order.commission)}</b></li>
      <li><span>Impuestos</span><b>{money(-order.taxes)}</b></li>
      <li className="grSub"><span>Antes de publicidad</span><b className={before<0?'grNeg':''}>{money(before)}</b></li>
      <li><span>Publicidad</span><b>{ads?money(-ads):'sin publicidad'}</b></li>
      <li className="pnTotal"><span>Ganancia final</span><b className={final<0?'grNeg':''}>{money(final)}</b></li>
    </ol>
    <small>Pagó con {order.payment}{order.installments?` · ${order.installments} cuotas`:''} · {order.arrived==='Ya te había comprado'?'':'Llegó por: '}{order.arrived?.toLowerCase()||(order.channel==='Mercado Libre'?'Mercado Libre':'no sabemos')}</small>
  </div>;
}

function Orders() {
  const [view,setView]=useState<typeof VIEWS[number][0]>('todas'),[sort,setSort]=useState<typeof SORTS[number][0]>('recientes'),[split,setSplit]=useState<Split>('dia'),[open,setOpen]=useState('10495');
  const rows=useMemo(()=>ORDERS.filter(order=>view==='todas'||(view==='pierden'?finalOf(order,split)<0:order.productMissing)).sort((a,b)=>sort==='venta'?b.total-a.total:sort==='mayor'?finalOf(b,split)-finalOf(a,split):sort==='menor'?finalOf(a,split)-finalOf(b,split):b.day-a.day),[view,sort,split]);
  const each=(value:number)=>money(value/MONTH.orders);
  return <>
    <div className="grTiles">
      <div><small>Ganancia antes de publicidad</small><b>{money(BEFORE_ADS)}</b><span>{each(BEFORE_ADS)} por venta · {MONTH.orders} ventas cobradas</span></div><i aria-hidden="true">−</i>
      <div><small>Publicidad</small><b className="grNeg">{money(MONTH.ads)}</b><span>{each(MONTH.ads)} por venta, en promedio</span></div><i aria-hidden="true">=</i>
      <div className="final"><small>Te quedó</small><b>{money(BEFORE_ADS-MONTH.ads)}</b><span>{each(BEFORE_ADS-MONTH.ads)} por venta · antes de gastos fijos</span></div>
    </div>
    <p className="pnHurt"><b>Una venta de $&nbsp;9.900 perdió $&nbsp;2.827 antes de contar la publicidad:</b> en la #10495, el envío gratis y las 6 cuotas se llevaron más de lo que deja el Agua micelar. Mirando solo la facturación, no te enterás.</p>
    <div className="grTools">
      <div className="grChips" role="group" aria-label="Qué ventas ver">{VIEWS.map(([key,label])=><button type="button" key={key} className={`grChip${view===key?' on':''}`} aria-pressed={view===key} onClick={()=>setView(key)}>{label}</button>)}</div>
      <select className="grSelect" aria-label="Ordenar la lista" value={sort} onChange={event=>setSort(event.target.value as typeof sort)}>{SORTS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
    </div>
    <div className="grTools grSplit"><small>Publicidad de cada venta:</small><div className="grChips" role="group" aria-label="Publicidad de cada venta">{SPLITS.map(([key,label])=><button type="button" key={key} className={`grChip${split===key?' on':''}`} aria-pressed={split===key} onClick={()=>setSplit(key)}>{label}</button>)}</div><small>{SPLIT_HELP[split]} El total no cambia.</small></div>
    <div className="pnTable" role="group" aria-label="Ventas de ejemplo">
      <div className="pnRow grRow pnHead"><span>Orden</span><span>Pago</span><span>Venta</span><span>Costos</span><span>Antes de publicidad</span><span>Ganancia final</span></div>
      {rows.map(order=>{const before=beforeOf(order),ads=adsOf(order,split),final=before-ads,isOpen=open===order.id;return <div key={order.id}>
        <button type="button" className={`pnRow grRow${isOpen?' open':''}`} onClick={()=>setOpen(isOpen?'':order.id)} aria-expanded={isOpen}>
          <span className="pnName"><ChevronDown aria-hidden="true"/><span><b>#{order.id} <small>· {order.day}/11</small></b><small>{order.channel} · {order.items}{order.arrived?` · ${order.arrived}`:''}</small>{order.productMissing&&<small className="grFlag">Falta costo</small>}</span></span>
          <span className="grPay"><i className="pnState g">Cobrada</i><small>{order.payment}</small></span>
          <span>{money(order.total)}</span>
          <span>{money(-costsOf(order))}</span>
          <span className={before<0?'grNeg':''}>{money(before)}</span>
          <span className={final<0?'grNeg':'grPos'}>{money(final)}<small className="grAds">{ads?`${money(-ads)} de publicidad`:'sin publicidad'}</small></span>
        </button>
        {isOpen&&<Detail order={order} split={split}/>}
      </div>;})}
      {!rows.length&&<p className="grEmpty">Ninguna de estas ventas entra en ese filtro.</p>}
    </div>
    <small className="pnNote">Vista ilustrativa con datos de ejemplo. Tocá una venta para ver la cuenta y probá las cuatro formas de repartir la publicidad.</small>
  </>;
}

export default function GananciaRealDemo() {
  const [view,setView]=useState<'orders'|'month'>('orders');
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Tus ventas, una por una</b><span>Noviembre 2026</span>
      <div className="pnSeg" role="group" aria-label="Vista">{([['orders','Venta por venta'],['month','Resumen del mes']] as const).map(([key,label])=><button type="button" aria-pressed={view===key} key={key} className={view===key?'on':''} onClick={()=>setView(key)}>{label}</button>)}</div>
    </div>
    {view==='orders'?<Orders/>:<>
      <p className="pnHurt"><b>De cada $&nbsp;100 que facturaste, te quedaron $&nbsp;{Math.round(NET/MONTH.revenue*100)}.</b> Las ventas dejaron {money(BEFORE_ADS)} antes de publicidad, y la publicidad y los gastos fijos se llevaron {money(MONTH.ads+MONTH.fixed)}.</p>
      <div className="grFall" role="table" aria-label="Desglose de noviembre">
        {FALL.map(row=><div key={row.label} role="row" className={`grFallRow${row.kind==='sub'?' sub':row.kind==='total'?' total':''}`}>
          <span role="cell">{row.label}</span>
          <div className="grTrack" aria-hidden="true"><i style={{left:`${row.start*100}%`,width:`${row.width*100}%`,background:row.color}}/></div>
          <b role="cell">{money(row.amount)}<small>{row.note??`${pct(Math.abs(row.amount)/MONTH.revenue*100)} de lo facturado`}</small></b>
        </div>)}
      </div>
      <div className="grQuality"><i className="pnState g">{MONTH.complete} con todos los datos</i><i className="pnState a">{MONTH.orders-MONTH.complete} sin el costo del producto</i><span>Hasta que los cargues, la ganancia del mes figura como <b>provisoria</b>.</span></div>
      <small className="pnNote">Vista ilustrativa con datos de ejemplo. Los gastos fijos se restan una sola vez del total del mes, no de cada venta.</small>
    </>}
  </div>;
}
