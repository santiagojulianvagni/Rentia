import type { CSSProperties } from 'react';
import { MessageCircleWarning } from 'lucide-react';
import { categoryRow, daysBetween, lastDay, monotributoAdvice, monthLong, type MonotributoModel, type MONOTRIBUTO_TABLE } from '../../lib/monotributo';
import type { InvoicedSales, OverpricedProducts } from '../../db/monotributo';

// Monotributo: lo primero que se lee (qué hacer y hasta cuándo) y los dos controles que no son el tope de ventas:
// lo que falta facturar y los productos más caros que el máximo por unidad. Las cuentas están en lib/monotributo.ts.
// Cada frase va entera en su propio párrafo: así se traduce bien.
const nf=new Intl.NumberFormat('es-AR',{maximumFractionDigits:0});
export const pesos=(value:number)=>`${value<0?'− ':''}$ ${nf.format(Math.abs(Math.round(value)))}`;
export const dayLabel=(day:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'}).format(new Date(`${day}T12:00:00Z`));

export function adviceText(model:MonotributoModel,table?:typeof MONOTRIBUTO_TABLE):{tone:'red'|'amber'|'green'|'dim';title:string;lines:string[];paperwork:boolean} {
  const recat=model.recats[0],kind=monotributoAdvice(model,table),month=monthLong(recat.month),close=dayLabel(lastDay(recat.lastCounted)),due=dayLabel(recat.deadline);
  const more=pesos(recat.feeDiff||0),less=pesos(-(recat.feeDiff||0)),fee=pesos(recat.fee||0);
  const change=recat.change==='up'?`Vas a pagar ${fee} por mes: ${more} más que ahora.`:'';
  const where=`El trámite se hace en ARCA con tu clave fiscal, en Monotributo › Recategorización, hasta el ${due}.`;
  if(kind==='exit')return {tone:'red',paperwork:false,title:'Pasaste el tope máximo del monotributo',lines:['La ley te deja afuera desde el día en que lo pasaste, sin esperar a la recategorización.','Hablá hoy con tu contador para pasarte al régimen general.']};
  if(recat.partial)return {tone:'dim',paperwork:false,title:'Falta el dato de algunos meses para decirte qué hacer',lines:[`Para la recategorización de ${month} ARCA mira tus ventas desde ${monthLong(recat.firstCounted)} de ${recat.firstCounted.slice(0,4)}, y Rentia no las tiene todas.`,'Sumá lo que vendiste antes en Otros canales y te lo decimos.']};
  if(kind==='out')return {tone:'red',paperwork:false,title:`En la recategorización de ${month} te pasás del monotributo`,lines:[`Vendiste ${pesos(recat.value)} en los meses que mira ARCA, más que el tope de la K.`,'Hablá con tu contador ahora: pasarías al régimen general.']};
  if(kind==='up')return {tone:'amber',paperwork:true,title:`Tenés que pasar a la categoría ${recat.category}`,lines:[change,where,'Si no lo hacés, ARCA puede cambiarte la categoría y cobrarte la diferencia.']};
  if(kind==='down')return {tone:'green',paperwork:true,title:`Podés bajar a la categoría ${recat.category} y pagar ${less} menos por mes`,lines:[`Pagarías ${fee} por mes.`,where]};
  if(kind==='same')return {tone:'green',paperwork:false,title:`Seguís en la categoría ${model.category}: no tenés que hacer ningún trámite`,lines:[`Tu cuota sigue en ${fee} por mes, hasta que ARCA actualice los valores.`]};
  if(kind==='over')return {tone:recat.change==='out'?'red':'amber',paperwork:true,title:`Ya vendiste ${pesos(-recat.room)} más que el tope de la ${model.category}`,lines:recat.change==='out'?[`En la recategorización de ${month} te pasarías del monotributo: hablalo ya con tu contador.`]:[`En la recategorización de ${month} te toca la categoría ${recat.category}.`,change,where]};
  const room=`Podés vender hasta ${pesos(recat.room)} más antes del ${close} sin subir de categoría`;
  if(kind==='tight')return {tone:'amber',paperwork:true,title:room,lines:recat.change==='out'?['Al ritmo que esperás te pasarías del monotributo: hablalo ya con tu contador.']:[`Al ritmo que esperás te vas a pasar: en ${month} te tocaría la categoría ${recat.category}.`,change]};
  return {tone:'green',paperwork:recat.change==='down',title:room,lines:recat.change==='down'?[`Al ritmo que esperás, en ${month} podés bajar a la categoría ${recat.category} y pagar ${less} menos por mes.`]:[`Al ritmo que esperás, en ${month} seguís en la categoría ${model.category} y no tenés que hacer ningún trámite.`]};
}

export function AdviceCard({model,table,children}:{model:MonotributoModel;table:typeof MONOTRIBUTO_TABLE;children?:React.ReactNode}) {
  const advice=adviceText(model,table),recat=model.recats[0],days=daysBetween(model.today,recat.deadline);
  return <div className={`p-card p-mono-advice p-mono-advice-${advice.tone}`}>
    <div className="p-mono-adviceBody">
      <span className="p-eyebrowS">QUÉ HACER AHORA</span>
      <h3>{advice.title}</h3>
      {advice.lines.filter(Boolean).map(line=><p key={line}>{line}</p>)}
    </div>
    <div className="p-mono-adviceSide">
      <div><small>{`Recategorización de ${monthLong(recat.month)}`}</small><b>{days===0?'Vence hoy':days===1?'Vence mañana':`Vence en ${days} días`}</b><span>{dayLabel(recat.deadline)}</span></div>
      {children}
    </div>
  </div>;
}

export function InvoicedCard({invoiced,onNavigate}:{invoiced:InvoicedSales|null;onNavigate:(section:string)=>void}) {
  const share=invoiced?.sales?(invoiced.sales-invoiced.missingSales)/invoiced.sales:0;
  return <div className="p-card p-reveal" style={{'--i':1} as CSSProperties}>
    <span className="p-eyebrowS">LO QUE FACTURASTE</span>
    {!invoiced?<>
      <h3 className="p-mono-cardTitle">Rentia todavía no conoce tus facturas</h3>
      <p className="p-sub">ARCA compara tus facturas con lo que cobraste. Si facturás desde Rentia, acá vas a ver qué ventas quedaron sin factura.</p>
      <button type="button" className="p-btn p-small" onClick={()=>onNavigate('facturas')}>Ver Facturación ARCA</button>
    </>:!invoiced.orders?<><h3 className="p-mono-cardTitle">Todavía no hay ventas para comparar</h3><p className="p-sub">{`Contamos las ventas desde que prendiste el facturador, el ${dayLabel(invoiced.since)}.`}</p></>:<>
      <h3 className="p-mono-cardTitle">{!invoiced.missingOrders?'Todas tus ventas tienen factura':invoiced.missingOrders===1?`1 venta por ${pesos(invoiced.missingSales)} no tiene factura`:`${nf.format(invoiced.missingOrders)} ventas por ${pesos(invoiced.missingSales)} no tienen factura`}</h3>
      <div className="p-mono-bar" aria-hidden="true"><i style={{width:`${share*100}%`} as CSSProperties}/></div>
      <p className="p-sub">{`Desde el ${dayLabel(invoiced.since)} vendiste ${pesos(invoiced.sales)} y facturaste ${pesos(invoiced.sales-invoiced.missingSales)}.`}</p>
      {invoiced.missingOrders>0&&<><p className="p-sub">Las ventas sin factura también cuentan para tu categoría.</p><p className="p-sub">Si las facturaste con otro sistema, marcalas en Facturación ARCA.</p><button type="button" className="p-btn p-small" onClick={()=>onNavigate('facturas')}>Revisar las facturas</button></>}
    </>}
  </div>;
}

export function UnitPriceCard({overpriced,limit}:{overpriced:OverpricedProducts;limit:number}) {
  const {count,items}=overpriced;
  return <div className="p-card p-reveal" style={{'--i':2} as CSSProperties}>
    <span className="p-eyebrowS">PRECIO MÁXIMO POR UNIDAD</span>
    <h3 className={`p-mono-cardTitle ${count?'p-mono-red':''}`}>{!count?'Ninguno de tus productos se pasa':count===1?'1 producto se pasa del precio máximo':`${nf.format(count)} productos se pasan del precio máximo`}</h3>
    <p className="p-sub">{`Un monotributista no puede vender un producto de más de ${pesos(limit)} por unidad.`}</p>
    {count>0&&<><ul className="p-mono-over">{items.map((item,index)=><li key={index}><span translate="no">{item.name}</span><b>{pesos(item.price)}</b></li>)}</ul>
      {count>items.length&&<p className="p-sub">{`Y ${count-items.length} más.`}</p>}
      <p className="p-mono-warn"><MessageCircleWarning aria-hidden="true"/><span>Si vendés uno, la ley te deja afuera del monotributo desde ese día. Consultalo con tu contador.</span></p></>}
    <p className="p-mono-dim">Miramos los precios publicados en Tiendanube y Mercado Libre.</p>
  </div>;
}

export function OtherLimits({model,table}:{model:MonotributoModel;table:typeof MONOTRIBUTO_TABLE}) {
  const row=categoryRow(model.category,table);
  return <details className="p-card p-mono-table"><summary>Qué más mira ARCA además de tus ventas</summary>
    <p className="p-sub">{`En la categoría ${model.category} tu local puede tener hasta ${row.area} m², usar hasta ${nf.format(row.power)} kWh de luz por año y pagar hasta ${pesos(row.rent)} de alquiler por año.`}</p>
    <p className="p-sub">Si alguno de esos datos es mayor, te toca la categoría más alta, aunque vendas menos.</p>
    <p className="p-sub">También compara lo que declarás con tus depósitos bancarios, tus compras y tus gastos.</p>
    <p className="p-mono-dim">Rentia no tiene esos datos: revisalos con tu contador.</p>
  </details>;
}
