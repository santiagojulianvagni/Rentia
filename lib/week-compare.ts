// Textos del resumen semanal cuando cambia la ganancia de una semana a otra. Si alguna de las dos
// semanas dio pérdida se habla en pesos ("pasaste de ganar $ X a perder $ Y"), nunca en porcentaje.

import { profitChange, relativeChange, type ComparisonBase, type PeriodChange } from './period-compare';

type Money=(value:number)=>string;
// Contra qué se compara: la semana anterior o, con la semana en curso, los mismos días de la anterior.
export const SAME_DAYS='en los mismos días de la semana anterior';

// "−$ 182.587" / "+$ 109.542": diferencia con signo, con el signo menos tipográfico.
export function signedMoney(value:number,money:Money) {
  const rounded=Math.round(value);
  return `${rounded>0?'+':rounded<0?'−':''}${money(Math.abs(rounded))}`;
}

const state=(value:number,money:Money)=>value>0?`ganar ${money(value)}`:value<0?`perder ${money(Math.abs(value))}`:'quedar en cero';

// Frase completa para el globo de la tarjeta de ganancia.
export function profitChangeSentence(current:number,previous:number,money:Money,ongoing=false) {
  const than=ongoing?SAME_DAYS:'la semana anterior';
  const diff=Math.round(current-previous);
  if(diff===0)return `Igual que ${than}.`;
  const amount=money(Math.abs(diff));
  if(previous>0&&current<0)return `Pasaste de ganar ${money(previous)} a perder ${money(Math.abs(current))}: son ${amount} menos.`;
  if(previous<0&&current>0)return `Pasaste de perder ${money(Math.abs(previous))} a ganar ${money(current)}: son ${amount} más.`;
  if(previous<0&&current<0)return `Perdiste ${amount} ${diff<0?'más':'menos'} que ${than}.`;
  if(previous>0&&current>0)return `Ganaste ${amount} ${diff>0?'más':'menos'} que ${than}.`;
  return `Pasaste de ${state(previous,money)} a ${state(current,money)}: son ${amount} ${diff>0?'más':'menos'}.`;
}

// Línea chica debajo de la diferencia: cuánto fue la semana anterior.
export function previousWeekNote(previous:number,money:Money,ongoing=false) {
  const when=ongoing?'En los mismos días de la semana anterior':'La semana anterior';
  const rounded=Math.round(previous);
  return rounded>0?`${when} ganaste ${money(rounded)}.`:rounded<0?`${when} perdiste ${money(Math.abs(rounded))}.`:`${when} quedaste en cero.`;
}

// Primera frase de "En pocas palabras", en partes: la parte con tono "perdida" se pinta de rojo.
export type StoryPart={text:string;tone?:'perdida'};
export function weekStoryLead({revenue,orders,profit,margin,revenueChange,previousProfit,money,ongoing=false}:{revenue:number;orders:number;profit:number;margin:number;revenueChange:number|null;previousProfit:number|null;money:Money;ongoing?:boolean}):StoryPart[] {
  const loss=Math.round(profit)<0;
  if(!orders) {
    // La semana recién empieza: sin ventas todavía, solo van corriendo los gastos.
    if(ongoing)return loss?[{text:'Todavía no hubo ventas esta semana. Los gastos ya suman '},{text:money(Math.abs(profit)),tone:'perdida'},{text:'.'}]:[{text:'Todavía no hubo ventas esta semana.'}];
    if(!loss)return [{text:'No hubo ventas registradas esta semana.'}];
    return [{text:'No hubo ventas registradas esta semana y '},{text:`perdiste ${money(Math.abs(profit))}`,tone:'perdida'},{text:'.'}];
  }
  const pct=revenueChange===null?'':` (${revenueChange>0?'+':''}${Math.round(revenueChange)}% frente a ${ongoing?'los mismos días de la semana anterior':'la semana anterior'})`;
  const sold=`Vendiste ${money(revenue)}${pct} en ${orders.toLocaleString('es-AR')} ${orders===1?'orden':'órdenes'}`,when=ongoing?'En los mismos días de la semana anterior':'La semana anterior';
  if(!loss)return [{text:`${sold} y te quedó una ganancia de ${money(profit)}, un margen de ${margin.toFixed(1).replace('.',',')}%.`}];
  // Cuánto se perdió por cada $ 100 vendidos: es el margen, en positivo y con centavos.
  const per100=revenue>0?`: por cada $ 100 vendidos se fueron $ ${(Math.abs(profit)/revenue*100).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})}`:'';
  const before=previousProfit===null||Math.round(previousProfit)===0?'':Math.round(previousProfit)>0?` ${when} habías ganado ${money(previousProfit)}.`:` ${when} habías perdido ${money(Math.abs(previousProfit))}.`;
  return [{text:`${sold}, pero `},{text:`perdiste ${money(Math.abs(profit))}`,tone:'perdida'},{text:`${per100}.${before}`}];
}

// "6 puntos más que la semana anterior": el margen se compara en puntos, dicho en palabras.
export function pointsText(delta:number) {
  const size=Math.abs(delta).toFixed(1).replace(/\.0$/,'').replace('.',',');
  return size==='0'?'Igual':`${size} ${size==='1'?'punto':'puntos'} ${delta>0?'más':'menos'}`;
}

// Tarjetas del resumen semanal. Con pérdida, la de ganancia dice "Pérdida" (en rojo). Semana sin ventas:
// margen y ticket no existen ("—") y facturación, órdenes y ticket no comparan (serían "-100%"); en su
// lugar va una sola línea neutra en Facturación. Ganancia e inversión comparan igual.
export type WeekCardMetrics={totalRevenue:number;profit:number;margin:number;totalOrders:number;totalAov:number;adSpend:number;totalAdSpend?:number};
export type WeekCard={title:string;value:string;change:PeriodChange|null;neutral?:boolean;hero?:boolean;negative?:boolean;quiet?:boolean;note?:string};
export function weekCards(m:WeekCardMetrics,p:WeekCardMetrics|null|undefined,base:ComparisonBase,money:Money):WeekCard[] {
  const loss=Math.round(m.profit)<0,noSales=!m.totalOrders,adSpend=m.totalAdSpend??m.adSpend;
  const margin=`${m.margin.toFixed(1).replace('.',',')}%`;
  return [
    {title:'Facturación',value:money(m.totalRevenue),change:relativeChange(m.totalRevenue,p?.totalRevenue,base),quiet:noSales,note:noSales?'No hubo ventas esta semana':undefined},
    {title:loss?'Pérdida':'Ganancia',value:money(m.profit),change:profitChange(m.profit,p?.profit,base),hero:true,negative:loss},
    {title:'Margen real',value:noSales?'—':margin,change:null,negative:!noSales&&m.margin<0,quiet:noSales},
    {title:'Órdenes',value:m.totalOrders.toLocaleString('es-AR'),change:relativeChange(m.totalOrders,p?.totalOrders,base),quiet:noSales},
    {title:'Inversión publicitaria',value:money(adSpend),change:relativeChange(adSpend,p?(p.totalAdSpend??p.adSpend):undefined,base),neutral:true},
    {title:'Ticket promedio',value:noSales?'—':money(m.totalAov),change:relativeChange(m.totalAov,p?.totalAov,base),quiet:noSales},
  ];
}
