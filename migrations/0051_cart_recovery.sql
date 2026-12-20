-- Carritos que después se compraron: un código anónimo (hash) del email y del teléfono de la orden,
-- para cruzarla con el carrito de la misma persona. Nunca el email ni el teléfono en sí.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS contact_keys TEXT;
