'use client';

import RpChart from './rp-chart';
import { compactMoney } from '../../lib/chart-series';
import type { stockHistory } from '../../lib/stock-history';

const short=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'UTC'}),long=new Intl.DateTimeFormat('es-AR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const at=(day:string)=>new Date(`${day}T12:00:00Z`);

// Cuánta plata hubo en stock cada día. Se empieza a guardar desde que la tienda usa esta versión.
export default function StockHistory({view,money}:{view:ReturnType<typeof stockHistory>;money:(value:number)=>string}) {
  const {days,change}=view,ago=change?.days===1?'1 día':`${change?.days} días`;
  return <div className="p-card p-reveal p-iv-history">
    <div className="p-cardHead"><div><span className="p-eyebrowS">HISTORIAL</span><h3>Tu plata en stock, día por día</h3>
      <p className="p-sub">{!change?'Empezamos a guardarlo hoy. Desde mañana vas a ver si sube o baja.':Math.abs(change.amount)<1?`Igual que hace ${ago}.`:change.amount>0?`Tenés ${money(change.amount)} más que hace ${ago}.`:`Tenés ${money(-change.amount)} menos que hace ${ago}.`}</p></div></div>
    {days.length>1&&<RpChart data={days.map(item=>({date:item.day,label:short.format(at(item.day)),detail:long.format(at(item.day)),value:item.value,dead:item.deadValue}))} valueKey="value" secondKey="dead" type="line" color="#21d4c2" secondColor="#ff6678" name="Plata en stock" secondName="Plata parada" legend total={money(days.at(-1)!.value)} secondTotal={money(days.at(-1)!.deadValue)} height={210} format={value=>money(value)} axisFormat={value=>compactMoney(value,money)}/>}
  </div>;
}
