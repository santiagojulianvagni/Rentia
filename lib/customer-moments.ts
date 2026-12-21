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

/** Posición del primer máximo (ante empate gana el primero). -1 si la lista está vacía o es todo cero. */
export function bestIndex(values:number[]) {
  let best=-1;
  values.forEach((value,index)=>{if(value>0&&(best<0||value>values[best]))best=index;});
  return best;
}

// Con menos órdenes que esto no hay patrón que mostrar.
export const MIN_ORDERS_FOR_CONCLUSION=5;

export type BestMoment={
  total:number;
  day:{index:number;phrase:string;orders:number};
  moment:{index:number;phrase:string;orders:number};
  // El día flojo, solo si se nota: "Los miércoles casi no te compran".
  slow:{index:number;phrase:string;orders:number}|null;
}|null;

/** El mejor día y el mejor momento del día; null si hay muy pocas órdenes para decir algo. */
export function bestMoment(days:number[],hours:number[]):BestMoment {
  const total=days.reduce((sum,value)=>sum+(Number(value)||0),0);
  if(total<MIN_ORDERS_FOR_CONCLUSION)return null;
  const moments=momentTotals(hours);
  const dayIndex=bestIndex(days),momentIndex=bestIndex(moments.map(moment=>moment.orders));
  if(dayIndex<0||momentIndex<0)return null;
  // Día flojo: el que menos vendió, si quedó muy por debajo del promedio (30 % o menos) y hay al menos 2 por día.
  let slow:NonNullable<BestMoment>['slow']=null;
  const average=total/7;
  if(total>=14) {
    let low=0;
    days.forEach((value,index)=>{if(value<days[low])low=index;});
    if(days[low]<=average*.3&&low!==dayIndex){const phrase=DAY_PLURAL[low];slow={index:low,phrase:phrase.charAt(0).toUpperCase()+phrase.slice(1),orders:days[low]};}
  }
  return {
    total,
    day:{index:dayIndex,phrase:DAY_PLURAL[dayIndex],orders:days[dayIndex]},
    moment:{index:momentIndex,phrase:moments[momentIndex].phrase,orders:moments[momentIndex].orders},
    slow,
  };
}
