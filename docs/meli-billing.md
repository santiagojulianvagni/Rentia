# Mercado Libre: cargos y factura

La sección `Cargos de Mercado Libre` junta tres cosas:

1. **Lo que se queda de cada venta**, por mes argentino: tarifa de venta y envío de las órdenes cobradas (`orders`) más Product Ads (`meli_ads_daily`). No depende de la factura. Un mes sin Product Ads leído se muestra como «—», nunca como $ 0.
2. **La factura** de cada período (`meli_invoices`: total, días, vencimiento, lo que falta pagar, percepciones) y sus cargos uno por uno (`meli_billing_entries`).
3. **El control**: lo facturado por cada venta contra lo que Rentia restó en ella. Solo avisa, no cambia la ganancia. El cargo por envío incluye el flete que pagó el comprador (`receiver_shipping_cost`): se descuenta antes de comparar y, si no se conoce y no cierra, esa venta queda afuera. Tolera $ 50 y compara únicamente lo que ya vino en una factura, con cargos de una sola venta.

Cuentas en `lib/meli-charges.ts` y `lib/meli-invoices.ts`; lectura en `lib/meli-billing-sync.ts` (`syncMeliCharges`); vista en `server/meli-charges-view.ts`.

## Lectura

- Se relee cada 12 horas como mínimo (Mercado Libre la recalcula una vez por día): todas las noches (`server/store-updates.ts`) y al abrir la sección si está vieja. A mano, con 5 minutos entre pedidos.
- Solo se releen los períodos abiertos, nuevos, que cambiaron o que cerraron hace menos de 45 días.
- Páginas de hasta 150 cargos, secuenciales, con `from_id=last_id`, orden ID ascendente. Una página corta no termina el reporte: hay que llegar a una vacía para BILL y otra para CREDIT_NOTE.
- Una clave por tienda, vendedor, grupo, período y cargo evita duplicados. Los importes se guardan en centavos. Mientras se relee un período, se sigue mostrando lo anterior.
- El período abierto puede llevar el nombre del mes que viene. Los días que abarca cambian según la cuenta.
- 206 no avanza. 429 respeta la pausa. 403 (falta el permiso de facturación) nunca se interpreta como $ 0: pausa 12 horas, y volver a conectar la corta.

## Interpretación

CHARGE suma y BONUS resta. Tipos desconocidos no se suman (están en el Excel). No se mezclan monedas. Las percepciones no se restan de la ganancia. Nunca restar la factura de la ganancia: la tarifa y el envío ya están en cada orden y la publicidad en Product Ads.

No se guardan nombres ni datos fiscales de compradores.

## Fuentes oficiales

- https://developers.mercadolibre.com.ar/es_ar/provisiones
- https://developers.mercadolibre.com.ar/en_us/services-sync-listings/best-practices-for-consuming-billing-reports-apis

Pruebas: `tests/meli-charges.test.mjs` y `tests/meli-charges-server.test.mjs`.
