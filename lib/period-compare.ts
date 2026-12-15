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
