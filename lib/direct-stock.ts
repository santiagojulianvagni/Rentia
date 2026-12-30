// Rentia lee el stock de la tienda pero no lo puede cambiar. Lo que se vende por fuera queda anotado en la venta
// (order_items.stock_pending) hasta que la persona lo descuenta en la tienda: mientras tanto, el stock de Rentia es el
// último que informó la tienda (source_stock) menos lo pendiente.
const pending=(row:string)=>`COALESCE((SELECT SUM(s.stock_pending) FROM order_items s WHERE s.user_id=${row}.user_id AND s.source_provider=${row}.provider AND s.external_variant_id=${row}.external_variant_id AND s.stock_pending>0),0)`;
// En la sincronización de productos (INSERT … ON CONFLICT DO UPDATE). Sin control de stock, queda NULL.
export const SYNCED_STOCK_SQL=`source_stock=excluded.source_stock,stock=CASE WHEN excluded.source_stock IS NULL THEN NULL ELSE GREATEST(excluded.source_stock-${pending('product_variants')},0) END`;
// Después de cargar, corregir o borrar una venta.
export const KEEP_SOURCE_STOCK_SQL='UPDATE product_variants SET source_stock=stock WHERE user_id=? AND provider=? AND external_variant_id=? AND source_stock IS NULL AND stock IS NOT NULL';
export const APPLY_STOCK_SQL=`UPDATE product_variants SET stock=GREATEST(source_stock-${pending('product_variants')},0) WHERE user_id=? AND provider=? AND external_variant_id=? AND stock IS NOT NULL AND source_stock IS NOT NULL`;
