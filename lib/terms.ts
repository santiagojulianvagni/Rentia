// Versión vigente de los Términos y condiciones. Cambiarla cuando cambie el texto:
// queda registrada junto con la aceptación de cada suscripción.
export const TERMS_VERSION='2026-11-08';

// Resumen que se muestra antes de suscribirse y en la página de baja.
export const SUBSCRIPTION_SUMMARY=[
  'El plan se cobra por adelantado y se renueva solo cada mes (o cada año, si elegís el pago anual).',
  'El precio final incluye IVA. Está en dólares y está sujeto a su cotización: se cobra en pesos al dólar oficial del día anterior a cada cobro, y si el monto sube más de un 10 % te avisamos antes.',
  'Podés darte de baja cuando quieras desde Plan y facturación, sin penalidades ni llamados.',
  'Si te das de baja, no se te cobra más y seguís usando el plan hasta el final del período ya pagado.',
  'Después pasás al plan Gratis: tus datos e historial se conservan.',
];

// Con Shopify el cobro va en dólares en la factura de Shopify: no hay pesos ni dólar oficial.
export const SHOPIFY_PRICE_TERM='Está en dólares y se suma a tu factura de Shopify. Shopify puede agregar los impuestos que correspondan en tu país.';
export function subscriptionSummary(provider?:'mercadopago'|'shopify') {
  return provider==='shopify'?SUBSCRIPTION_SUMMARY.map((item,index)=>index===1?SHOPIFY_PRICE_TERM:item):SUBSCRIPTION_SUMMARY;
}
