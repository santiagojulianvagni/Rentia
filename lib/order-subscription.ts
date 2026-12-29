// Ventas por suscripción. La primera compra lleva publicidad como cualquier venta; las renovaciones no, porque a ese
// cliente ya lo habías ganado. Tiendanube lo informa en cada orden (is_subscription e is_subscription_initial).
export type OrderSubscription='first'|'renewal'|'';
// null: la respuesta no lo dice (la versión vieja de la API). Si es de una suscripción pero no aclara cuál, cuenta como la
// primera: así nunca se le saca la publicidad a una venta sin estar seguros.
export function subscriptionOf(order:Record<string,unknown>):OrderSubscription|null {
  if(typeof order.is_subscription!=='boolean')return null;
  return !order.is_subscription?'':order.is_subscription_initial===false?'renewal':'first';
}
