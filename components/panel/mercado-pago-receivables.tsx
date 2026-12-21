'use client';

import type { ReceivableDay } from '../../lib/receivables';

// Filas de «Plata por cobrar» del Cashflow con lo que libera Mercado Pago cada día (si está conectado
// y con la opción prendida). Sin las ventas de Mercado Libre: el Cashflow ya las cuenta al entregarse.
const weekday=new Intl.DateTimeFormat('es-AR',{weekday:'long',day:'numeric',month:'short',timeZone:'UTC'});
const asDate=(day:string)=>new Date(`${day}T12:00:00Z`);

export default function MercadoPagoReceivableRows({receivables,money}:{receivables:{days:ReceivableDay[];amount:number}|null|undefined;money:(value:number)=>string}) {
  const days=receivables?.days||[];
  if(!days.length)return null;
  return <>
    {days.slice(0,5).map(item=><li key={`mp-${item.date}`}><span>Mercado Pago · {weekday.format(asDate(item.date))}</span><small className="p-sub">{item.orders} {item.orders===1?'cobro':'cobros'}</small><b className="p-mono">{money(item.amount)}</b></li>)}
    {days.length>5&&<li><span className="p-sub">Y {days.length-5} {days.length-5===1?'día más':'días más'} de Mercado Pago</span><b className="p-mono">{money(days.slice(5).reduce((sum,item)=>sum+item.amount,0))}</b></li>}
  </>;
}
