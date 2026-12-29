import { z } from 'zod';

// Los filtros de la lista de facturas: los mismos para verla, aprobar todas y bajar el Excel.
export const InvoiceFilters=z.object({
  month:z.string().regex(/^\d{4}-\d{2}$/).optional(),
  channel:z.enum(['tiendanube','shopify','mercadolibre']).optional(),
  query:z.string().trim().max(80).optional(),
});
export function invoiceFilters(url:URL) {
  const read=(name:string)=>url.searchParams.get(name)||undefined,parsed=InvoiceFilters.safeParse({month:read('month'),channel:read('channel'),query:read('q')});
  return parsed.success?parsed.data:{};
}
