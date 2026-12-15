// Cómo se cobra cada venta, para la plata por cobrar del Cashflow (sin base de datos, para probarlo solo).
// - mercadolibre: se cobra al entregar (solo cuenta si el envío sigue en curso).
// - pagonube: Pago Nube con plazo de acreditación configurado (fecha conocida).
// - pagonube-sin-plazo: Pago Nube sin plazo configurado (no sabemos la fecha hasta que lo cargues).
// - mercadopago: Mercado Pago (lo acredita según tu plazo en Mercado Pago; no lo vemos).
// - otro: transferencia, efectivo u otros procesadores.

export type ReceivableKind='mercadolibre'|'pagonube'|'pagonube-sin-plazo'|'mercadopago'|'otro';

const PAGO_NUBE=/(?:pago[-_ ]?nube|nuvem[-_ ]?pago)/i;
const MERCADO_PAGO=/mercado[-_ ]?pago/i;

export function receivableKind(order:{provider:string;payment_method?:string|null},payoutDays:number|null):ReceivableKind {
  if(order.provider==='mercadolibre')return 'mercadolibre';
  const method=String(order.payment_method||'');
  if(PAGO_NUBE.test(method))return payoutDays?'pagonube':'pagonube-sin-plazo';
  if(MERCADO_PAGO.test(method))return 'mercadopago';
  return 'otro';
}
