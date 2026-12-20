-- Borrado automático de datos viejos (limpieza diaria en /api/cron/retention, ver db/retention.ts).

-- Contacto de los carritos abandonados: se borra a los 90 días en todas las tiendas.
CREATE INDEX IF NOT EXISTS idx_abandoned_checkouts_contact_age ON abandoned_checkouts(created_at) WHERE contact_encrypted IS NOT NULL;

-- Avisos de las plataformas: se borran a los 30 días de recibidos.
CREATE INDEX IF NOT EXISTS idx_webhook_events_received ON webhook_events(received_at);

-- Avisos de Shopify ya guardados: solo queda lo que lee el reintento (la tienda, el tema, el número de
-- la orden o del producto y el cobro de Rentia). Se arma con las columnas de la fila, sin leer el aviso
-- entero: un texto del comprador con el carácter \u0000 haría fallar la lectura del JSON. Solo se lee
-- el aviso del cobro de Rentia, que no trae datos de compradores.
UPDATE webhook_events SET payload_json=json_build_object(
  'shop',external_store_id,
  'topic',event_type,
  'payload',json_strip_nulls(json_build_object(
    'id',resource_id,
    'app_subscription',CASE WHEN event_type='app_subscriptions/update' AND payload_json LIKE '{%' AND strpos(payload_json,'\u0000')=0
      THEN json_build_object('admin_graphql_api_id',payload_json::json->'payload'->'app_subscription'->'admin_graphql_api_id') END
  ))
)::text
WHERE provider='shopify';
