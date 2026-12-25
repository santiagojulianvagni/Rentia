'use client';

// Pantalla que se puede tocar de la página "Ganancia real". Datos ilustrativos.
// Como en el panel: la ganancia de cada orden es antes de publicidad; la publicidad y los gastos
// fijos se restan una sola vez del total del mes.
import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import './ganancia-real.css';

type Channel='Tiendanube'|'Mercado Libre'|'Shopify';
type Order={id:string;day:number;channel:Channel;payment:string;items:string;total:number;product:number;productSource:string;productMissing?:boolean;shipping:number;shippingSource:string;commission:number;commissionSource:string;commissionEstimated?:boolean;taxes:number};
const TAX_LABEL='Tu configuración: 3 %';
const ORDERS:Order[]=[
  {id:'10482',day:14,channel:'Tiendanube',payment:'Pago Nube',items:'Sérum vitamina C + Crema niacinamida',total:46300,product:16000,productSource:'Costo cargado por SKU',shipping:3900,shippingSource:'Real, de la orden',commission:2180,commissionSource:'Informada por Tiendanube',taxes:1389},
  {id:'10495',day:18,channel:'Tiendanube',payment:'Pago Nube · 6 cuotas sin interés',items:'Agua micelar 400 ml',total:9900,product:5200,productSource:'Costo cargado por SKU',shipping:5400,shippingSource:'Real, de la orden (envío gratis)',commission:1830,commissionSource:'Informada por Tiendanube · incluye las cuotas',taxes:297},
  {id:'4398',day:19,channel:'Mercado Libre',payment:'Mercado Pago',items:'Protector solar FPS 50 ×2',total:29800,product:14600,productSource:'Costo cargado por SKU',shipping:4300,shippingSource:'Informado por Mercado Libre',commission:4470,commissionSource:'Cargo por venta informado por Mercado Libre',taxes:894},
  {id:'1187',day:20,channel:'Shopify',payment:'Mercado Pago',items:'Kit hidratación',total:38900,product:0,productSource:'Falta cargar el costo',productMissing:true,shipping:3500,shippingSource:'Envío promedio que configuraste',commission:1556,commissionSource:'Tu regla: Mercado Pago 4 %',taxes:1167},
  {id:'10511',day:22,channel:'Tiendanube',payment:'Pago Nube',items:'Crema niacinamida',total:21500,product:6800,productSource:'Costo cargado por SKU',shipping:3900,shippingSource:'Real, de la orden',commission:1090,commissionSource:'Calculada con la tarifa pública de Pago Nube (plan Impulso, cobro a 7 días)',commissionEstimated:true,taxes:645},
  {id:'10514',day:23,channel:'Tiendanube',payment:'Transferencia',items:'Sérum vitamina C ×2 (10 % off)',total:44640,product:18400,productSource:'Costo cargado por SKU',shipping:0,shippingSource:'Real, de la orden (retiro en el local)',commission:0,commissionSource:'Tu regla: transferencia sin comisión',taxes:1339},
];
// Resumen de noviembre (412 órdenes). Mismos números que el estado de resultados de ejemplo.
const MONTH={revenue:14620000,productCost:4970800,shipping:1316000,commissions:1023400,taxes:438600,ads:3101000,fixed:1950000,orders:412,complete:398};

const money=(value:number)=>`${value<0?'−\u00a0':''}$\u00a0${Math.abs(Math.round(value)).toLocaleString('es-AR')}`;
const pct=(value:number)=>`${value.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})} %`;
const costsOf=(order:Order)=>order.product+order.shipping+order.commission+order.taxes;
const profitOf=(order:Order)=>order.total-costsOf(order);
// Como en el panel: con un costo sin cargar o una comisión estimada, la ganancia de la orden es provisoria.
const provisionalOf=(order:Order)=>Boolean(order.productMissing||order.commissionEstimated);
const stateOf=(order:Order):[string,string]=>order.productMissing?['Falta costo','a']:order.commissionEstimated?['Estimada','p']:['Completa','g'];

const BEFORE_ADS=MONTH.revenue-MONTH.productCost-MONTH.shipping-MONTH.commissions-MONTH.taxes;
const NET=BEFORE_ADS-MONTH.ads-MONTH.fixed;
// Cascada: cada costo se dibuja donde termina el anterior, como el desglose del panel.
type FallRow={label:string;amount:number;start:number;width:number;color:string;kind:'income'|'cost'|'sub'|'total';note?:string};
function buildFall():FallRow[] {
  const rows:FallRow[]=[{label:'Facturación',amount:MONTH.revenue,start:0,width:1,color:'#3b8cff',kind:'income',note:`${MONTH.orders} órdenes cobradas`}];
  let left=MONTH.revenue;
  const cost=(label:string,amount:number,color:string,note?:string)=>{left-=amount;rows.push({label,amount:-amount,start:left/MONTH.revenue,width:amount/MONTH.revenue,color,kind:'cost',note});};
  const sub=(label:string,kind:'sub'|'total',color:string)=>rows.push({label,amount:left,start:0,width:Math.max(0,left)/MONTH.revenue,color,kind});
  cost('Costo de productos',MONTH.productCost,'#ff6678');cost('Envíos',MONTH.shipping,'#ff6678');cost('Comisiones',MONTH.commissions,'#ff6678');cost('Impuestos',MONTH.taxes,'#ff6678');
  sub('Ganancia antes de publicidad','sub','#21d4c2');
  cost('Publicidad',MONTH.ads,'#ff6fae','Meta, Google y TikTok');cost('Gastos fijos',MONTH.fixed,'#f5c451','alquiler, sueldos, apps');
  sub('Ganancia neta','total','#32d583');
  return rows;
}
const FALL=buildFall();

export default function GananciaRealDemo() {
  const [view,setView]=useState<'orders'|'month'>('orders');
  const [channel,setChannel]=useState<'Todas'|Channel>('Todas');
  const [sort,setSort]=useState<'day'|'total'|'profit'>('day');
  const [open,setOpen]=useState('10495');
  const rows=useMemo(()=>ORDERS.filter(order=>channel==='Todas'||order.channel===channel).sort((a,b)=>sort==='total'?b.total-a.total:sort==='profit'?profitOf(b)-profitOf(a):b.day-a.day),[channel,sort]);
  const fall=FALL,beforeAds=BEFORE_ADS,net=NET;
  return <div className="pnDemo">
    <div className="pnDemoBar">
      <b>Ganancia real</b><span>Noviembre 2026</span>
      <div className="pnSeg" role="tablist" aria-label="Vista">{([['orders','Orden por orden'],['month','Resumen del mes']] as const).map(([key,label])=><button type="button" role="tab" aria-selected={view===key} key={key} className={view===key?'on':''} onClick={()=>setView(key)}>{label}</button>)}</div>
    </div>
    {view==='orders'?<>
      <div className="grTools" role="group" aria-label="Canal"><small>Canal:</small>{(['Todas','Tiendanube','Mercado Libre','Shopify'] as const).map(item=><button type="button" key={item} className={`grChip${channel===item?' on':''}`} aria-pressed={channel===item} onClick={()=>setChannel(item)}>{item}</button>)}</div>
      <p className="pnHurt"><b>Una venta de $&nbsp;9.900 te hizo perder $&nbsp;2.827:</b> en la orden #10495 el envío gratis y las 6 cuotas sin interés se llevaron más de lo que deja el Agua micelar. Mirando solo la facturación, no te enterás.</p>
      <div className="pnTable" role="group" aria-label="Órdenes de ejemplo">
        <div className="pnRow pnHead">
          <span>Orden</span>
          <button type="button" className={sort==='day'?'on':''} aria-pressed={sort==='day'} aria-label="Ordenar por fecha" onClick={()=>setSort('day')}>Fecha</button>
          <button type="button" className={sort==='total'?'on':''} aria-pressed={sort==='total'} aria-label="Ordenar por venta" onClick={()=>setSort('total')}>Venta</button>
          <span>Costos</span>
          <button type="button" className={sort==='profit'?'on':''} aria-pressed={sort==='profit'} aria-label="Ordenar por ganancia" onClick={()=>setSort('profit')}>Ganancia*</button>
          <span>Datos</span>
        </div>
        {rows.map(order=>{const [label,tone]=stateOf(order);const profit=profitOf(order);const isOpen=open===order.id;return <div key={order.id}>
          <button type="button" className={`pnRow${isOpen?' open':''}`} onClick={()=>setOpen(isOpen?'':order.id)} aria-expanded={isOpen}>
            <span className="pnName"><ChevronDown aria-hidden="true"/><span><b>#{order.id}</b><small>{order.channel} · {order.items}</small></span></span>
            <span>{order.day}/11</span>
            <span>{money(order.total)}</span>
            <span>{money(costsOf(order))}</span>
            <span className={`pnStrong ${profit<0?'grNeg':''}`}>{money(profit)}{provisionalOf(order)&&<small className="grProv">provisoria</small>}</span>
            <span><i className={`pnState ${tone}`}>{label}</i></span>
          </button>
          {isOpen&&<div className="pnBreak grBreak">
            <span>Orden <b>#{order.id}</b> · {order.channel} · {order.payment}</span>
            <ol>
              <li><span>Venta</span><b>{money(order.total)}</b></li>
              <li><span>Productos<small>{order.productSource}</small></span><b>{order.productMissing?'Falta':money(-order.product)}</b></li>
              <li><span>Envío<small>{order.shippingSource}</small></span><b>{money(-order.shipping)}</b></li>
              <li><span>Comisión<small>{order.commissionSource}</small></span><b>{money(-order.commission)}</b></li>
              <li><span>Impuestos<small>{TAX_LABEL}</small></span><b>{money(-order.taxes)}</b></li>
              <li className="pnTotal"><span>{provisionalOf(order)?'Ganancia provisoria':'Te queda antes de publicidad'}</span><b className={profit<0?'grNeg':''}>{money(profit)} ({pct(profit/order.total*100)})</b></li>
            </ol>
            <small>{order.productMissing?'Falta el costo del Kit hidratación: esta ganancia todavía no lo descuenta y queda marcada como provisoria hasta que lo cargues.':order.commissionEstimated?'Tiendanube todavía no informó el cargo exacto de esta venta: la comisión está calculada con la tarifa pública de Pago Nube y la ganancia queda provisoria hasta que llegue el cargo real.':profit<0?'Cada costo sale de la orden o de tu configuración. Esta venta perdió plata antes de gastar un peso en publicidad.':'Cada costo sale de la orden o de tu configuración: no es un promedio del mes.'}</small>
          </div>}
        </div>;})}
      </div>
      <small className="pnNote">*Antes de publicidad. Vista ilustrativa con datos de ejemplo: tocá una orden para ver su cuenta y filtrá por canal.</small>
    </>:<>
      <p className="pnHurt"><b>De cada $&nbsp;100 que facturaste, te quedaron $&nbsp;{Math.round(net/MONTH.revenue*100)}.</b> Las órdenes dejaron {money(beforeAds)} antes de publicidad, y la publicidad y los gastos fijos se llevaron {money(MONTH.ads+MONTH.fixed)} de eso.</p>
      <div className="grFall" role="table" aria-label="Desglose de noviembre">
        {fall.map(row=><div key={row.label} role="row" className={`grFallRow${row.kind==='sub'?' sub':row.kind==='total'?' total':''}`}>
          <span role="cell">{row.label}</span>
          <div className="grTrack" aria-hidden="true"><i style={{left:`${row.start*100}%`,width:`${row.width*100}%`,background:row.color}}/></div>
          <b role="cell">{money(row.amount)}<small>{row.note??`${pct(Math.abs(row.amount)/MONTH.revenue*100)} de lo facturado`}</small></b>
        </div>)}
      </div>
      <div className="grQuality"><i className="pnState g">{MONTH.complete} completas</i><i className="pnState p">{MONTH.orders-MONTH.complete} provisorias</i><span>Hay órdenes con datos pendientes: la ganancia del mes figura como <b>provisoria</b> hasta completarlos.</span></div>
      <small className="pnNote">Vista ilustrativa con datos de ejemplo. La ganancia neta es la de las órdenes menos la publicidad y los gastos fijos del mes, restados una sola vez.</small>
    </>}
  </div>;
}
