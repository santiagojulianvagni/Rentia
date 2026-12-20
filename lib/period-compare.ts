// Comparación con el período anterior: se decide una sola vez por período si hay base para comparar,
// y se aplica igual a todas las tarjetas (facturación, ganancia, margen, ticket…). Con muy pocas
// ventas en el período anterior, ninguna variación dice algo útil.

export const MIN_PREVIOUS_ORDERS=5;

export type ComparisonBase='cargando'|'si'|'no';

export function comparisonBase(previous:{totalOrders:number;totalRevenue:number}|null|undefined):ComparisonBase {
  if(!previous)return 'cargando';
  return previous.totalOrders>=MIN_PREVIOUS_ORDERS&&previous.totalRevenue>0?'si':'no';
}

// Variaciones porcentuales enormes (más de 500 %) no se leen bien: con base válida se muestra
// la diferencia en pesos en lugar del porcentaje.
export const MAX_RELATIVE_CHANGE=500;

type PreviousTotals={totalOrders:number;totalRevenue:number};

// "El período anterior (22 oct al 20 nov)": nombra el período anterior con sus fechas, como en el globo
// de la pastilla. Sin fechas válidas queda solo el nombre. Si las fechas caen en otro año, se agrega el año.
const shortDate=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'UTC'});
const dayOf=(iso:string)=>{const time=Date.parse(`${iso}T12:00:00Z`);return Number.isFinite(time)?new Date(time):null;};
export function previousPeriodName(period:{start:string;end:string}|null|undefined,who='El período anterior',thisYear?:number) {
  const start=period?dayOf(period.start):null,end=period?dayOf(period.end):null;
  if(!start||!end||end<start)return who;
  const label=(date:Date)=>shortDate.format(date).replace(/\./g,'').replace(/ de /g,' ');
  const year=thisYear??new Date().getUTCFullYear(),withYear=start.getUTCFullYear()!==year||end.getUTCFullYear()!==year;
  const text=(date:Date)=>withYear?`${label(date)} ${date.getUTCFullYear()}`:label(date);
  return `${who} (${period!.start===period!.end?text(start):`${text(start)} al ${text(end)}`})`;
}

// Por qué no se compara, en una frase: "El período anterior tuvo solo 4 ventas."
export function noBaseReason(previous:PreviousTotals|null|undefined,who='El período anterior') {
  const orders=Math.max(0,Math.round(Number(previous?.totalOrders||0)));
  if(orders===0)return `${who} no tuvo ventas.`;
  if(orders<MIN_PREVIOUS_ORDERS)return `${who} tuvo solo ${orders} ${orders===1?'venta':'ventas'}.`;
  return `${who} no tuvo facturación.`;
}

// Explicación completa para la pastilla "Sin base para comparar" (se ve al pasar el mouse o al tocarla).
export function noBaseExplanation(previous:PreviousTotals|null|undefined,who='El período anterior') {
  // La segunda vez se nombra sin las fechas: "La semana anterior (30 nov al 6 dic)" → "la semana anterior".
  const plain=who.replace(/\s*\(.*\)$/,'');
  return `${noBaseReason(previous,who)} Con tan pocas ventas cualquier porcentaje engaña: un pedido más o menos cambia todo. Cuando ${plain.charAt(0).toLowerCase()}${plain.slice(1)} tenga ${MIN_PREVIOUS_ORDERS} ventas o más, vuelve la comparación.`;
}

// Línea de Acciones cuando no se avisan caídas de margen ni de ventas por falta de base.
export function alertsNoBaseNote(previous:PreviousTotals|null|undefined) {
  const reason=noBaseReason(previous,'').trim().replace(/\.$/,'');
  return `No comparamos con el período anterior: ${reason}. Cuando haya ${MIN_PREVIOUS_ORDERS} o más, acá te avisamos si el margen o las ventas cayeron.`;
}

// Crecimiento para la imagen de Compartir (sin montos). Vacío cuando no hay base, cuando alguno de los
// dos valores es negativo o cero (un porcentaje sobre una pérdida no se entiende, y sin ventas un "-100%"
// no dice nada) o cuando es enorme.
export function shareGrowth(current:number,previous:number|undefined,base:ComparisonBase) {
  if(base!=='si'||previous===undefined||!(previous>0)||!(current>0))return '';
  const value=Math.round((current-previous)/previous*100);
  if(Math.abs(value)>MAX_RELATIVE_CHANGE)return '';
  return `${value>0?'+':''}${value}%`;
}

// Variación contra el período anterior para una tarjeta. La ganancia puede ser negativa: si alguno de
// los dos períodos dio pérdida, el porcentaje no se entiende ("−136 %") y se muestra la diferencia en pesos,
// pero solo con base: si el período anterior tuvo menos de 5 ventas (o ninguna), tampoco se compara en pesos.
export type PeriodChange=
  |{kind:'sin-anterior'}
  |{kind:'sin-base'}
  |{kind:'muy-grande'}
  |{kind:'porcentaje';value:number}
  |{kind:'pesos';diff:number;current:number;previous:number};

export function relativeChange(current:number,previous:number|undefined|null,base:ComparisonBase):PeriodChange {
  if(previous===undefined||previous===null||base==='cargando')return {kind:'sin-anterior'};
  if(base==='no')return {kind:'sin-base'};
  if(previous===0&&current===0)return {kind:'porcentaje',value:0};
  if(!(previous>0))return {kind:'muy-grande'};
  const value=(current-previous)/previous*100;
  return Math.abs(value)>MAX_RELATIVE_CHANGE?{kind:'muy-grande'}:{kind:'porcentaje',value};
}

export function profitChange(current:number,previous:number|undefined|null,base:ComparisonBase):PeriodChange {
  if(previous===undefined||previous===null||base==='cargando')return {kind:'sin-anterior'};
  if(base==='no')return {kind:'sin-base'};
  const pesos={kind:'pesos' as const,diff:current-previous,current,previous};
  if(current<0||previous<0)return pesos;
  if(previous===0)return pesos;
  const value=(current-previous)/previous*100;
  return Math.abs(value)>MAX_RELATIVE_CHANGE?pesos:{kind:'porcentaje',value};
}
