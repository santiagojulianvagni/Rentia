// Cuándo volver a pedirle a Tiendanube la comisión real de una venta que todavía no la informó.
// Tiendanube pidió no consultar el mismo pedido una y otra vez: son pocas consultas y cada vez más
// espaciadas (el cargo de Pago Nube puede aparecer días después de la venta).
const HOUR=60*60*1000,DAY=24*HOUR;
// Pago Nube y Mercado Pago informan el cargo: al pagarse, a las 6 horas, al día, a los 4, a los 11 y a los 21 días.
const GATEWAY_WAITS=[6*HOUR,DAY,3*DAY,7*DAY,10*DAY];
// Los demás medios (transferencia directa, efectivo) casi nunca informan un cargo.
const OTHER_WAITS=[6*HOUR,DAY];
const GATEWAY=/pago[-_ ]?nube|nuvem[-_ ]?pago|mercado[-_ ]?pago/i;
// El historial importado, más viejo que esto, se consulta una sola vez.
export const COMMISSION_RECENT_MS=30*DAY;

export const commissionWaits=(paymentMethod:string|null|undefined)=>GATEWAY.test(String(paymentMethod||''))?GATEWAY_WAITS:OTHER_WAITS;

// attempts: consultas ya hechas sin respuesta, contando la de ahora. since: cuándo se pagó la venta (o se creó).
// null = no se vuelve a consultar.
export function nextCommissionCheck(input:{attempts:number;paymentMethod:string|null|undefined;since:string|null|undefined;now:number}):string|null {
  const since=Date.parse(input.since||'');
  if(!Number.isFinite(since)||input.now-since>COMMISSION_RECENT_MS)return null;
  const wait=commissionWaits(input.paymentMethod)[input.attempts-1];
  return wait===undefined?null:new Date(input.now+wait).toISOString();
}
