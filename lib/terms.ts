// Versión vigente de los Términos y condiciones. Cambiarla cuando cambie el texto:
// queda registrada junto con la aceptación de cada suscripción.
export const TERMS_VERSION='2026-12-19';

// Resumen que se muestra antes de suscribirse y en la página de baja.
export const SUBSCRIPTION_SUMMARY=[
  'El plan se cobra por adelantado y se renueva solo cada mes (o cada año, si elegís el pago anual).',
  'El precio final incluye IVA y está en dólares. Se cobra en pesos al dólar oficial (valor de venta) que tomamos cada mañana, así que el monto en pesos puede subir o bajar. Si sube más de un 10 % respecto del último cobro (o del precio completo, si ese cobro tuvo el descuento de un cambio de plan), te avisamos por mail.',
  'Si pasás a un plan más caro en el mismo ciclo, o del pago mensual al anual, rige apenas lo autorizás en Mercado Pago y del primer cobro descontamos lo que no usaste del período ya cobrado. Los demás cambios (a un plan más barato o del anual al mensual) rigen cuando termina el período ya pagado.',
  'Podés darte de baja cuando quieras desde Plan y facturación, sin penalidades ni llamados.',
  'Si te das de baja, no se te cobra más. Con el plan mensual seguís usándolo hasta el final del mes ya pagado.',
  'Con el plan anual lo usás hasta el final del mes en curso: los meses usados se cobran a precio mensual y te devolvemos el resto.',
  'Después pasás al plan Gratis: tus datos e historial se conservan.',
];

// Con Shopify el cobro va en dólares en la factura de Shopify: no hay pesos ni dólar oficial,
// y los cambios de plan los ajusta Shopify.
export const SHOPIFY_PRICE_TERM='Está en dólares y se suma a tu factura de Shopify. Shopify puede agregar los impuestos que correspondan en tu país.';
export const SHOPIFY_CHANGE_TERM='Si cambiás de plan, el nuevo rige cuando lo aprobás en Shopify, y Shopify ajusta en tu factura lo que ya pagaste del anterior.';
export function subscriptionSummary(provider?:'mercadopago'|'shopify') {
  return provider==='shopify'?SUBSCRIPTION_SUMMARY.map((item,index)=>index===1?SHOPIFY_PRICE_TERM:index===2?SHOPIFY_CHANGE_TERM:item):SUBSCRIPTION_SUMMARY;
}
