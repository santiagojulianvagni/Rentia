// Clientes: qué días y en qué momento del día te compran (hora de Argentina), y la conclusión escrita
// que va arriba de los gráficos. Funciones puras: se prueban en tests/customer-moments.test.mjs.

export type Moment={name:string;range:string;from:number;to:number;phrase:string};
// Los momentos del día: de "from" (incluida) a "to" (sin incluir).
export const MOMENTS:Moment[]=[
  {name:'Madrugada',range:'0 a 7 h',from:0,to:7,phrase:'de madrugada, de 0 a 7 h'},
  {name:'Mañana',range:'7 a 12 h',from:7,to:12,phrase:'a la mañana, de 7 a 12 h'},
  {name:'Mediodía',range:'12 a 15 h',from:12,to:15,phrase:'al mediodía, de 12 a 15 h'},
  {name:'Tarde',range:'15 a 19 h',from:15,to:19,phrase:'a la tarde, de 15 a 19 h'},
  {name:'Noche',range:'19 a 24 h',from:19,to:24,phrase:'a la noche, de 19 a 24 h'},
];
// Lunes primero, como los días del perfil de clientes.
export const DAY_SHORT=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
const DAY_PLURAL=['los lunes','los martes','los miércoles','los jueves','los viernes','los sábados','los domingos'];

/** Órdenes por momento del día, a partir de las 24 horas (0 a 23). */
export function momentTotals(hours:number[]) {
  return MOMENTS.map(moment=>({...moment,orders:hours.slice(moment.from,moment.to).reduce((total,value)=>total+(Number(value)||0),0)}));
}

// Con menos ventas que esto no se puede hablar de un día o un horario mejor: una venta más cambia todo.
export const MIN_ORDERS_FOR_CONCLUSION=30;
// Cuánto se tienen que apartar los valores del promedio para no ser casualidad (ji cuadrado, 95 % de confianza).
const NOT_CHANCE:Record<number,number>={5:9.49,7:12.59};

/** Los que se destacan de verdad (hasta 3: los que casi empatan van juntos); vacío si la diferencia puede ser casualidad. */
export function standOut(values:number[]):number[] {
  const total=values.reduce((sum,value)=>sum+(Number(value)||0),0),average=total/values.length;
  if(total<MIN_ORDERS_FOR_CONCLUSION||values.reduce((sum,value)=>sum+(value-average)**2/average,0)<(NOT_CHANCE[values.length]??Infinity))return [];
  const top=Math.max(...values),best=values.flatMap((value,index)=>value>average&&(top-value)/Math.sqrt(top+value)<1?[index]:[]);
  return best.length<=3?best:[];
}

type Best={index:number;phrase:string;orders:number};
export type BestMoment={total:number;days:Best[];moments:Best[];
  // El día flojo, solo si se nota: "Los miércoles casi no te compran".
  slow:Best|null};

/** Los mejores días y momentos del día. Sin nada que se destaque, las listas quedan vacías. */
export function bestMoment(days:number[],hours:number[]):BestMoment {
  const total=days.reduce((sum,value)=>sum+(Number(value)||0),0),moments=momentTotals(hours);
  const best=standOut(days);
  let slow:Best|null=null;
  if(total>=MIN_ORDERS_FOR_CONCLUSION&&best.length) {
    let low=0;
    days.forEach((value,index)=>{if(value<days[low])low=index;});
    if(days[low]<=total/7*.3){const phrase=DAY_PLURAL[low];slow={index:low,phrase:phrase.charAt(0).toUpperCase()+phrase.slice(1),orders:days[low]};}
  }
  return {total,days:best.map(index=>({index,phrase:DAY_PLURAL[index],orders:days[index]})),moments:standOut(moments.map(moment=>moment.orders)).map(index=>({index,phrase:moments[index].phrase,orders:moments[index].orders})),slow};
}
