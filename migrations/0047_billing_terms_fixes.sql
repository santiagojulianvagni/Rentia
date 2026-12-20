-- Devoluciones: una sola por cobro y motivo. dedupe_key es, por ejemplo, 'annual:mp:<id del pago>' o
-- 'withdrawal:<pedido>:<id del pago>': dos pedidos al mismo tiempo no crean dos devoluciones.
ALTER TABLE billing_refunds ADD COLUMN IF NOT EXISTS dedupe_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_refunds_dedupe ON billing_refunds(dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_billing_refunds_payment ON billing_refunds(mp_payment_id) WHERE mp_payment_id IS NOT NULL;

-- Precio completo del plan (en pesos) cuando el primer cobro de una subida lleva descuento: el aviso
-- de suba por el dólar compara contra este precio y no contra ese primer cobro rebajado.
ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS checkout_list_amount DOUBLE PRECISION;

-- Términos: las tiendas que ya existían cuando se publicó la versión 2026-12-19 aceptaron una anterior
-- (al registrarse, al elegir o al pagar un plan). Quedan anotadas como aceptación anterior de la tienda
-- ('legacy'), así su equipo tiene los 30 días de aviso antes de que la nueva versión sea obligatoria.
-- person_key no lleva datos de la tienda: al borrar la cuenta, store_user_id queda en NULL.
INSERT INTO terms_acceptances (store_user_id,person_key,terms_version,accepted_at,source,ip_hash,user_agent)
SELECT a.user_id,'legacy',CASE WHEN s.terms_version IS NOT NULL AND s.terms_version<'2026-12-19' THEN s.terms_version ELSE '2026-11-08' END,COALESCE(s.terms_accepted_at,a.created_at),'legacy',NULL,NULL
FROM accounts a LEFT JOIN subscriptions s ON s.user_id=a.user_id
WHERE NOT EXISTS (SELECT 1 FROM terms_acceptances t WHERE t.store_user_id=a.user_id AND t.source='legacy');
CREATE INDEX IF NOT EXISTS idx_terms_acceptances_store ON terms_acceptances(store_user_id, source);

-- Al borrar una cuenta, las aceptaciones de sesiones viejas sin Clerk (person_key 'store:<id>') dejan
-- de llevar el id de la tienda: queda la prueba de la aceptación, sin el vínculo con la tienda.
CREATE OR REPLACE FUNCTION rentia_unlink_terms_acceptances() RETURNS trigger AS $$
BEGIN
  UPDATE terms_acceptances SET person_key='store:deleted' WHERE person_key='store:'||OLD.user_id;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS accounts_unlink_terms ON accounts;
CREATE TRIGGER accounts_unlink_terms AFTER DELETE ON accounts FOR EACH ROW EXECUTE FUNCTION rentia_unlink_terms_acceptances();
