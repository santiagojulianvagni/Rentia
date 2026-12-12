'use client';

import { orderDetailsHref } from '../../../lib/order-review-links';
import { ArrowRight, ShieldCheck, TriangleAlert } from 'lucide-react';
import { DataQuality, Dashboard, useMoney, date, RpRing } from '../shared';

type QualityKey=keyof DataQuality['dimensions'];
const qualityDimensionMeta:Array<{id:QualityKey;label:string;detail:string;section:string;action:string;mark:string}>=[
  {id:'products',label:'Costo de productos',detail:'Cada artículo vendido necesita un costo de Tiendanube o uno manual.',section:'costos',action:'Completar costos',mark:'SKU'},
  {id:'shipping',label:'Costos de envío',detail:'Usamos el costo real informado y el promedio guardado como respaldo.',section:'configuracion',action:'Configurar envíos',mark:'ENV'},
  {id:'commissions',label:'Comisiones',detail:'Validamos la regla del medio de pago o la comisión general.',section:'configuracion',action:'Revisar comisiones',mark:'COM'},
  {id:'taxes',label:'Impuestos',detail:'Confirmamos que la regla fiscal de la tienda ya fue revisada.',section:'configuracion',action:'Configurar impuestos',mark:'IMP'},
];
const missingCostLabel:Record<string,string>={claim:'Reclamo abierto',products:'Costo de producto',shipping:'Envío',commissions:'Comisión',taxes:'Impuesto'};

export function DataQualitySection({dashboard,onNavigate}:{dashboard:Dashboard|null;onNavigate:(section:string)=>void}) {
  const money=useMoney();
  if (!dashboard?.quality) return <div className="p-empty">Analizando la calidad de tus datos…</div>;
  const quality=dashboard.quality;
  const statusLabel={empty:'Sin actividad',excellent:'Excelente',good:'Buena',warning:'Requiere atención',critical:'Incompleta'}[quality.status];
  const revenueCoverage=dashboard.metrics.revenue?Math.round(quality.coveredRevenue/dashboard.metrics.revenue*100):0;
  const issues=qualityDimensionMeta.filter(item=>quality.dimensions[item.id].missing>0);
  const firstIssue=issues[0];
  // Además de los costos: reembolsos por conciliar e impuestos en cero (puede ser correcto, pero conviene confirmarlo).
  const refundsPending=quality.postSale?.refundPending??0;
  const taxesZero=quality.totalOrders>0&&dashboard.metrics.taxes===0;
  const extraIssues=[
    ...(refundsPending>0?[{key:'refunds',title:`${refundsPending} ${refundsPending===1?'reembolso por conciliar':'reembolsos por conciliar'}`,detail:'Hasta conciliarlos, la ganancia de esas ventas puede cambiar.',section:'ordenes',action:'Revisar'}]:[]),
    ...(taxesZero?[{key:'taxes0',title:'Impuestos en $ 0 en todas las ventas',detail:'Si tu tienda paga impuestos sobre las ventas (por ejemplo, Ingresos Brutos), cargalos para que la ganancia sea real.',section:'configuracion',action:'Confirmar'}]:[]),
  ];
  return <>
    <div className="p-head"><div><div className="p-eyebrow">CONFIABILIDAD DE RENTABILIDAD</div><h1>Calidad de <em>datos</em></h1><p>Rentia revisa cada orden del período y separa lo confirmado de lo que todavía necesita información. Así nunca tomás decisiones con una ganancia incompleta.</p></div>{firstIssue&&<div className="p-actions"><button type="button" className="p-btn p-primary" onClick={()=>onNavigate(firstIssue.section)}>Corregir pendientes <ArrowRight className="p-i" aria-hidden="true"/></button></div>}</div>
    <div className="p-grid p-g3" style={{marginBottom:16}}>
      <div className="p-card p-reveal"><div className="p-scoreBig"><RpRing value={quality.score} size={124} color={quality.score>=90?'#32d583':quality.score>=70?'#21d4c2':'#f5c451'}/><div><span className={`p-chip ${quality.status==='excellent'||quality.status==='good'?'p-g':quality.status==='empty'?'p-n':'p-a'}`}>{statusLabel}</span><h3 style={{margin:'8px 0 4px'}}>{quality.status==='empty'?'Esperando las primeras ventas':quality.completeOrders===quality.totalOrders?'Todos los costos están identificados':'Sabemos exactamente qué falta completar'}</h3><p className="p-sub" style={{margin:0}}>{quality.status==='empty'?'Cuando ingresen órdenes, este control se actualizará automáticamente.':`${quality.completeOrders.toLocaleString('es-AR')} de ${quality.totalOrders.toLocaleString('es-AR')} órdenes tienen todos sus costos identificados.`}</p></div></div></div>
      <div className="p-grid p-g3 p-span2">{([['Órdenes completas',<>{quality.completeOrders.toLocaleString('es-AR')} <small className="p-sub">/ {quality.totalOrders.toLocaleString('es-AR')}</small></>,'Con producto, envío, comisión e impuestos.',''],['Facturación respaldada',money(quality.coveredRevenue),`${revenueCoverage}% de la facturación cobrada del período.`,''],['Ganancia confirmada',money(quality.coveredProfit),'Solo órdenes completas, antes de descontar publicidad.',quality.coveredProfit<0?'p-neg':'p-pos']] as const).map(([label,value,detail,tone],index)=><div className="p-card p-kpi p-reveal" style={{'--i':index+1} as React.CSSProperties} key={label}><small>{label}</small><b className={`p-mono ${tone}`} style={{fontSize:21}}>{value}</b><span className="p-sub" style={{fontSize:11.5}}>{detail}</span></div>)}</div>
    </div>
    <div className="p-cardHead" style={{marginTop:6}}><div><span className="p-eyebrowS">COBERTURA POR COSTO</span><h3>Qué tan completa está cada parte</h3></div><span className="p-sub">Se actualiza al cambiar el período</span></div>
    <div className="p-grid p-g4" style={{marginBottom:16}}>{qualityDimensionMeta.map((item,index)=>{const dimension=quality.dimensions[item.id];const complete=dimension.percent===100;return <div className="p-card p-reveal p-dimCard" style={{'--i':index} as React.CSSProperties} key={item.id}><div className="p-cardHead" style={{marginBottom:8}}><span className="p-mk">{item.mark}</span><b className="p-mono" style={{fontSize:20,color:complete?'var(--green)':'var(--amber)'}}>{dimension.percent}%</b></div><h4>{item.label}</h4><p className="p-sub">{item.detail}</p><div className="p-meter"><i style={{width:`${dimension.percent}%`,background:complete?'var(--green)':'var(--amber)'}}/></div><div className="p-cardHead" style={{margin:0}}><span className="p-sub">{dimension.complete.toLocaleString('es-AR')} de {(dimension.total||0).toLocaleString('es-AR')} órdenes</span>{dimension.missing>0?<button type="button" className="p-btn p-small p-ghost" onClick={()=>onNavigate(item.section)}>{item.action} →</button>:<span className="p-chip p-g">✓ Completo</span>}</div></div>;})}</div>
    <div className="p-grid p-g2" style={{marginBottom:16}}>
      <div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">PRÓXIMAS ACCIONES</span><h3>{issues.length+extraIssues.length?'Qué conviene corregir':'Todo está cubierto'}</h3></div><span className={`p-chip ${issues.length+extraIssues.length?'p-a':'p-g'}`}>{issues.length+extraIssues.length||'✓'}</span></div>
        {extraIssues.map(item=><button type="button" className="p-issue" key={item.key} onClick={()=>onNavigate(item.section)}><TriangleAlert className="p-i" aria-hidden="true"/><span><b>{item.title}</b><small>{item.detail}</small></span><em>{item.action} →</em></button>)}
        {issues.length?issues.map(item=>{const dimension=quality.dimensions[item.id];return <button type="button" className="p-issue" key={item.id} onClick={()=>onNavigate(item.section)}><TriangleAlert className="p-i" aria-hidden="true"/><span><b>{dimension.missing.toLocaleString('es-AR')} {dimension.missing===1?'orden necesita':'órdenes necesitan'} {item.label.toLowerCase()}</b><small>{item.detail}</small></span><em>Corregir →</em></button>;}):extraIssues.length?null:<div className="p-empty"><ShieldCheck className="p-i" aria-hidden="true"/><br/><b>Rentabilidad lista para decidir</b><br/>Todas las órdenes cobradas del período tienen los datos necesarios.</div>}
      </div>
      <div className="p-card p-reveal" style={{'--i':1} as React.CSSProperties}><span className="p-eyebrowS">CÓMO LO CALCULAMOS</span><h3 style={{margin:'4px 0 12px'}}>Sin completar huecos con números inventados</h3>{([['Primero, datos reales','Producto y envío informados por el canal.'],['Después, tus reglas','Comisiones, impuestos y respaldos configurados.'],['Por último, advertimos','Si falta algo, la orden no cuenta como confirmada.']] as const).map(([title,detail],index)=><div className="p-stepRow" key={title}><span>{index+1}</span><div><b>{title}</b><small>{detail}</small></div></div>)}</div>
    </div>
    {!!quality.postSale?.orders.length&&<div className="p-card p-reveal" style={{marginBottom:16}}><div className="p-cardHead"><div><span className="p-eyebrowS">POSVENTA</span><h3>Reclamos y reembolsos, por separado</h3></div>{quality.postSale.openClaims>0&&<span className="p-chip p-r">{quality.postSale.openClaims} abierto{quality.postSale.openClaims===1?'':'s'}</span>}</div>
      <p className="p-sub" style={{margin:'0 0 6px'}}>{quality.postSale.openClaims} reclamos abiertos informados · {quality.postSale.refundOrders} pedidos con reembolso o contracargo. {quality.postSale.refundPending??quality.postSale.refundOrders} por conciliar. Los ajustes confirmados se descuentan como pérdidas, no como ventas ni ganancia cero. {quality.postSale.claimsUnchecked?`${quality.postSale.claimsUnchecked} órdenes todavía sin consulta confirmada de reclamos.`:''}</p>
      <p className="p-sub" style={{margin:'0 0 12px'}}>Abrí «Revisar reclamo y reembolso» en el pedido para consultar Mercado Libre o registrar un reembolso total con producto no recuperado. El reclamo se gestiona en Mercado Libre; Rentia consulta su estado y los pagos, no realiza devoluciones de dinero.</p>
      <div className="p-tableWrap"><table><tbody>{quality.postSale.orders.map(order=><tr key={`${order.provider}:${order.externalOrderId}`}><td><a href={orderDetailsHref(order)}><b>#{order.externalOrderId}</b></a></td><td><span className="p-chip p-a">{order.state}</span></td><td className="p-sub">{order.refundAmount===null?'Importe de reembolso no informado':`Reembolsado: ${money(order.refundAmount,order.currency)}`}</td><td className="p-r"><a className="p-btn p-small" href={orderDetailsHref(order,true)}>Revisar reclamo y reembolso</a></td></tr>)}</tbody></table></div>
    </div>}
    {quality.incompleteOrders.length>0&&<div className="p-card p-reveal"><div className="p-cardHead"><div><span className="p-eyebrowS">ÓRDENES A REVISAR</span><h3>Ventas con información pendiente</h3></div><button type="button" className="p-btn p-small" onClick={()=>onNavigate('ordenes')}>Ver todas las órdenes <ArrowRight className="p-i" aria-hidden="true"/></button></div>
      <div className="p-tableWrap"><table><thead><tr><th>Orden</th><th>Fecha</th><th className="p-r">Venta</th><th>Datos pendientes</th></tr></thead><tbody>{quality.incompleteOrders.map(order=><tr key={`${order.provider}:${order.externalOrderId}`}><td><a href={orderDetailsHref(order)}><b>#{order.orderNumber||order.externalOrderId}</b></a></td><td>{date(order.date)}</td><td className="p-r p-mono">{money(order.total,order.currency)}</td><td>{order.missing.map(item=><span className="p-chip p-a" key={item} style={{marginRight:4}}>{missingCostLabel[item]||item}</span>)}</td></tr>)}</tbody></table></div>
    </div>}
  </>;
}

