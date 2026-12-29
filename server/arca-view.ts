import { database } from '../db/client';
import { arcaConfigured, arcaEnvironment } from '../lib/arca/client';
import { IVA_RATES, type IvaRate, type InvoiceLine, type IvaBucket } from '../lib/arca/rules';
import { INVOICE_PAGE, INVOICE_TABS, invoicingProblem, PROBLEM_TEXT, nearMonthEnd, daysToMonthEnd, type InvoiceTab, type InvoicingNotice, type MonthEnd } from '../lib/invoice-list';
import { LEGAL } from '../lib/legal';
import { ARGENTINA_DAY_SQL, argentinaDay, argentinaDayStart } from '../lib/local-date';
import { AUTO_AFTER, countAuthorized, getArcaSettings, INVOICE_COLUMNS, invoiceRow, ORDER_OFF, setProductIva, type ArcaSettings, type InvoicingChannel } from './arca-invoicing';

// Lo que muestra la pantalla de facturación: configuración, avisos, lista con filtros y el Excel para el contador.

const nullable = (value: unknown) => value === null || value === undefined ? null : String(value);

// Factura ya emitida de una venta que después se anuló o se devolvió entera, sin nota de crédito.
const CREDIT_DUE = `(i.kind='factura' AND i.status='authorized' AND i.credit_dismissed_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM invoices n WHERE n.user_id=i.user_id AND n.provider=i.provider AND n.external_order_id=i.external_order_id AND n.kind='nota_credito')
  AND EXISTS (SELECT 1 FROM orders o WHERE o.user_id=i.user_id AND o.provider=i.provider AND o.external_order_id=i.external_order_id AND ${ORDER_OFF}))`;
const TAB_SQL: Record<InvoiceTab, string> = {
  approve: "(i.status='draft' AND i.status_detail IS NULL)",
  issued: "i.status IN ('authorized','pending','issuing')",
  // Un borrador con aviso es dudoso: se decide de a uno.
  review: `(i.status IN ('needs_review','rejected') OR (i.status='draft' AND i.status_detail IS NOT NULL) OR ${CREDIT_DUE})`,
  all: '1=1',
};
// El mes de un comprobante: el de su fecha si ya se emitió; si no, el de la venta.
const INVOICE_MONTH = `(CASE WHEN i.invoice_date IS NOT NULL THEN substr(i.invoice_date,1,4)||'-'||substr(i.invoice_date,5,2) ELSE left(${ARGENTINA_DAY_SQL('i.sale_date')},7) END)`;

export type InvoiceFilter = { month?: string; channel?: string; query?: string };
function filterSql(userId: string, filter: InvoiceFilter) {
  const where = ['i.user_id=?'], params: unknown[] = [userId];
  if (filter.channel) { where.push('i.provider=?'); params.push(filter.channel); }
  if (filter.month) { where.push(`${INVOICE_MONTH}=?`); params.push(filter.month); }
  const query = filter.query?.trim().replace(/^#/, '').toLowerCase();
  if (query) {
    // Número de venta, de factura (con o sin ceros y punto de venta), CAE o producto.
    const like = `%${query.replace(/[\\%_]/g, char => `\\${char}`)}%`, digits = /^(?:\d{1,5}-)?0*(\d{1,8})$/.exec(query)?.[1];
    where.push(`(lower(COALESCE(i.order_number,i.external_order_id))=? OR i.external_order_id=? OR i.cae=?${digits ? ' OR i.number=?' : ''} OR EXISTS (SELECT 1 FROM jsonb_array_elements(i.lines) line WHERE lower(line->>'description') LIKE ?))`);
    params.push(query, query, query, ...(digits ? [Number(digits)] : []), like);
  }
  return { where: where.join(' AND '), params };
}

export async function invoiceList(userId: string, options: InvoiceFilter & { tab: InvoiceTab; page?: number }) {
  const { where, params } = filterSql(userId, options), page = Math.max(1, options.page ?? 1), tab = TAB_SQL[options.tab];
  const [counts, rows] = await Promise.all([
    database().prepare(`SELECT ${INVOICE_TABS.map(key => `SUM(CASE WHEN ${TAB_SQL[key]} THEN 1 ELSE 0 END) AS ${key}_count`).join(',')},
      SUM(CASE WHEN ${tab} THEN CASE WHEN i.kind='factura' THEN i.total_cents ELSE -i.total_cents END ELSE 0 END) AS total FROM invoices i WHERE ${where}`).bind(...params).first<Record<string, number | null>>(),
    database().prepare(`SELECT ${INVOICE_COLUMNS.split(',').map(column => `i.${column}`).join(',')},${CREDIT_DUE} AS credit_due,
      EXISTS (SELECT 1 FROM invoices n WHERE n.related_invoice_id=i.id AND n.kind='nota_credito') AS credited
      FROM invoices i WHERE ${where} AND ${tab} ORDER BY i.id DESC LIMIT ? OFFSET ?`).bind(...params, INVOICE_PAGE, (page - 1) * INVOICE_PAGE).all<Record<string, unknown>>(),
  ]);
  return {
    counts: Object.fromEntries(INVOICE_TABS.map(key => [key, Number(counts?.[`${key}_count`] ?? 0)])) as Record<InvoiceTab, number>,
    totalCents: Number(counts?.total ?? 0), page, pageSize: INVOICE_PAGE,
    invoices: rows.results.map(row => {
      const item = invoiceRow(row);
      return {
        id: item.id, provider: item.provider, orderNumber: item.orderNumber ?? item.externalOrderId, kind: item.kind, letter: item.letter, pointOfSale: item.pointOfSale, number: item.number,
        saleDate: argentinaDay(item.saleDate), invoiceDate: item.invoiceDate, totalCents: item.totalCents, ivaCents: item.ivaCents, lines: item.lines,
        status: item.status, statusDetail: item.statusDetail, cae: item.cae, emailStatus: item.emailStatus, hasCreditNote: Boolean(row.credited), creditDue: Boolean(row.credit_due),
      };
    }),
  };
}

// Todas las que esperan aprobación y no tienen dudas, con el filtro que se está viendo.
export async function approvableIds(userId: string, filter: InvoiceFilter) {
  const { where, params } = filterSql(userId, filter);
  const rows = await database().prepare(`SELECT i.id FROM invoices i WHERE ${where} AND ${TAB_SQL.approve} ORDER BY i.id LIMIT 5000`).bind(...params).all<{ id: number }>();
  return rows.results.map(row => Number(row.id));
}

// Ventas cobradas de este mes que todavía no se facturaron (sin contar las que ya están saliendo).
async function monthEnd(userId: string, settings: ArcaSettings, now: Date): Promise<MonthEnd | null> {
  const today = argentinaDay(now.toISOString());
  if (!nearMonthEnd(today) || !settings.channels.length) return null;
  const month = today.slice(0, 7), since = [settings.startDate.slice(0, 10), `${month}-01`].sort()[1];
  const row = await database().prepare(`SELECT COUNT(*) AS count,COALESCE(SUM(o.total),0) AS total FROM orders o
    WHERE o.user_id=? AND o.payment_status='paid' AND o.status<>'cancelled' AND o.provider IN (${settings.channels.map(() => '?').join(',')}) AND o.source_created_at>=?
      AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.user_id=o.user_id AND i.provider=o.provider AND i.external_order_id=o.external_order_id AND i.kind='factura' AND i.status IN ('authorized','external','skipped','pending','issuing'))`)
    .bind(userId, ...settings.channels, argentinaDayStart(since)).first<{ count: number; total: number }>();
  return Number(row?.count) ? { month, daysLeft: daysToMonthEnd(today), count: Number(row!.count), totalCents: Math.round(Number(row!.total) * 100) } : null;
}

// Lo que hay para mirar: si está frenada, cuántas esperan una decisión y el fin de mes.
export async function invoicingNotice(userId: string, now = new Date()): Promise<InvoicingNotice | null> {
  const settings = await getArcaSettings(userId);
  if (!settings?.activatedAt) return null;
  const [counts, end] = await Promise.all([
    database().prepare(`SELECT SUM(CASE WHEN ${TAB_SQL.review} THEN 1 ELSE 0 END) AS review,SUM(CASE WHEN ${CREDIT_DUE} THEN 1 ELSE 0 END) AS credits FROM invoices i WHERE i.user_id=?`).bind(userId).first<{ review: number | null; credits: number | null }>(),
    monthEnd(userId, settings, now),
  ]);
  const problem = invoicingProblem(settings.status);
  return { problem: problem && PROBLEM_TEXT[problem], review: Number(counts?.review ?? 0), credits: Number(counts?.credits ?? 0), monthEnd: end };
}

export async function invoicingView(userId: string, now = new Date(), options: InvoiceFilter & { tab?: InvoiceTab; page?: number } = {}) {
  const settings = await getArcaSettings(userId), environment = arcaEnvironment(), month = argentinaDay(now.toISOString()).slice(0, 7).replace('-', '');
  const [integrations, notice, monthRow, summary, months, account, authorized, ownRates] = await Promise.all([
    database().prepare("SELECT DISTINCT provider FROM integrations WHERE user_id=? AND status='connected'").bind(userId).all<{ provider: string }>(),
    invoicingNotice(userId, now),
    database().prepare(`SELECT COALESCE(SUM(CASE WHEN kind='factura' THEN total_cents ELSE -total_cents END),0) AS total,COALESCE(SUM(CASE WHEN kind='factura' THEN iva_cents ELSE -iva_cents END),0) AS iva,COUNT(*) AS count FROM invoices WHERE user_id=? AND status='authorized' AND environment=? AND invoice_date LIKE ?`)
      .bind(userId, environment, `${month}%`).first<{ total: number; iva: number; count: number }>(),
    database().prepare(`SELECT SUM(CASE WHEN ${TAB_SQL.approve} THEN 1 ELSE 0 END) AS drafts,SUM(CASE WHEN ${TAB_SQL.approve} THEN i.total_cents ELSE 0 END) AS draft_cents,SUM(CASE WHEN i.status IN ('pending','issuing') THEN 1 ELSE 0 END) AS sending FROM invoices i WHERE i.user_id=?`)
      .bind(userId).first<{ drafts: number | null; draft_cents: number | null; sending: number | null }>(),
    database().prepare(`SELECT DISTINCT ${INVOICE_MONTH} AS month FROM invoices i WHERE i.user_id=? ORDER BY 1 DESC LIMIT 36`).bind(userId).all<{ month: string }>(),
    // CUIT cargado en la configuración inicial: completa el campo mientras el facturador no está configurado.
    settings ? null : database().prepare('SELECT cuit FROM accounts WHERE user_id=?').bind(userId).first<{ cuit: string | null }>(),
    countAuthorized(userId),
    database().prepare('SELECT COUNT(*) AS total FROM arca_product_iva WHERE user_id=?').bind(userId).first<{ total: number }>(),
  ]);
  const connected = integrations.results.map(row => row.provider).filter((provider): provider is InvoicingChannel => ['tiendanube', 'shopify', 'mercadolibre'].includes(provider));
  // Sin una pestaña pedida: primero lo que necesita una decisión.
  const review = notice?.review ?? 0, drafts = Number(summary?.drafts ?? 0), tab = options.tab ?? (drafts ? 'approve' : review ? 'review' : 'issued');
  return {
    ready: arcaConfigured(), environment,
    // CUIT que la tienda pone como representante en ARCA: el de la empresa (lib/legal), fijo y separado
    // de ARCA_CUIT (el del certificado, que en pruebas puede ser otro). Nunca se muestra vacío.
    rentiaCuit: LEGAL.taxId.replace(/\D/g, ''), rentiaName: LEGAL.company,
    connected: connected.length ? connected : ['tiendanube'] as InvoicingChannel[],
    suggestedCuit: account?.cuit ?? null,
    settings: settings ? (({ padronCheckedAt: _checked, monotributoCategory: _category, ...rest }) => rest)(settings) : null,
    active: Boolean(settings?.activatedAt), autoAfter: AUTO_AFTER, authorizedCount: authorized, ownRates: Number(ownRates?.total ?? 0),
    summary: { monthCents: Number(monthRow?.total ?? 0), monthIvaCents: Number(monthRow?.iva ?? 0), monthCount: Number(monthRow?.count ?? 0), drafts, draftCents: Number(summary?.draft_cents ?? 0), review, sending: Number(summary?.sending ?? 0) },
    credits: notice?.credits ?? 0, monthEnd: notice?.monthEnd ?? null,
    months: months.results.map(row => row.month), tab,
    list: await invoiceList(userId, { ...options, tab }),
  };
}

// --- Excel para el contador: los comprobantes emitidos, de a tandas ---
export type InvoiceExport = {
  date: string; kind: 'factura' | 'nota_credito'; letter: 'B' | 'C'; pointOfSale: number; number: number; provider: string; order: string; description: string;
  netCents: number; ivaCents: number; totalCents: number; iva: Array<Pick<IvaBucket, 'rate' | 'base' | 'amount'>>; cae: string | null; caeDue: string | null; related: string | null;
};
const EXPORT_BATCH = 500;
export async function* invoiceExport(userId: string, filter: InvoiceFilter): AsyncGenerator<InvoiceExport> {
  const { where, params } = filterSql(userId, filter);
  for (let after = 0; ;) {
    const rows = await database().prepare(`SELECT i.id,i.invoice_date,i.kind,i.letter,i.point_of_sale,i.number,i.provider,i.order_number,i.external_order_id,i.lines,i.net_cents,i.iva_cents,i.total_cents,i.iva,i.cae,i.cae_due,r.point_of_sale AS related_point,r.number AS related_number
      FROM invoices i LEFT JOIN invoices r ON r.id=i.related_invoice_id WHERE ${where} AND i.status='authorized' AND i.environment=? AND i.id>? ORDER BY i.id LIMIT ?`)
      .bind(...params, arcaEnvironment(), after, EXPORT_BATCH).all<Record<string, unknown>>();
    for (const row of rows.results) {
      const read = <T>(value: unknown) => (typeof value === 'string' ? JSON.parse(value) : value ?? []) as T, date = String(row.invoice_date), code = (point: unknown, number: unknown) => `${String(point).padStart(5, '0')}-${String(number).padStart(8, '0')}`;
      yield {
        date: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`, kind: row.kind as InvoiceExport['kind'], letter: row.letter as 'B' | 'C', pointOfSale: Number(row.point_of_sale), number: Number(row.number),
        provider: String(row.provider), order: String(row.order_number ?? row.external_order_id), description: read<InvoiceLine[]>(row.lines).map(line => `${line.quantity} × ${line.description}`).join(', ').slice(0, 500),
        netCents: Number(row.net_cents), ivaCents: Number(row.iva_cents), totalCents: Number(row.total_cents), iva: read<IvaBucket[]>(row.iva).map(({ rate, base, amount }) => ({ rate, base, amount })),
        cae: nullable(row.cae), caeDue: nullable(row.cae_due), related: row.related_number ? code(row.related_point, row.related_number) : null,
      };
    }
    if (rows.results.length < EXPORT_BATCH) return;
    after = Number(rows.results.at(-1)!.id);
  }
}

// --- IVA por producto ---
export type ProductIva = { provider: string; id: string; name: string; image: string | null; rate: IvaRate | null };
const productRow = (row: Record<string, unknown>): ProductIva => ({ provider: String(row.provider), id: String(row.external_product_id), name: String(row.name ?? row.external_product_id), image: nullable(row.image_url), rate: row.rate === null || row.rate === undefined ? null : Number(row.rate) as IvaRate });

// Sin búsqueda: los que tienen un IVA propio. Con búsqueda: los productos que coinciden.
export async function productIvaList(userId: string, query = '') {
  const text = query.trim().toLowerCase();
  const rows = text
    ? await database().prepare(`SELECT p.provider,p.external_product_id,p.name,p.image_url,pi.rate FROM products p LEFT JOIN arca_product_iva pi ON pi.user_id=p.user_id AND pi.provider=p.provider AND pi.external_product_id=p.external_product_id
        WHERE p.user_id=? AND p.rentia_archived=0 AND lower(p.name) LIKE ? ORDER BY p.name LIMIT 20`).bind(userId, `%${text.replace(/[\\%_]/g, char => `\\${char}`)}%`).all<Record<string, unknown>>()
    : await database().prepare(`SELECT pi.provider,pi.external_product_id,p.name,p.image_url,pi.rate FROM arca_product_iva pi LEFT JOIN products p ON pi.user_id=p.user_id AND pi.provider=p.provider AND pi.external_product_id=p.external_product_id
        WHERE pi.user_id=? ORDER BY p.name LIMIT 500`).bind(userId).all<Record<string, unknown>>();
  return rows.results.map(productRow);
}

// Cambia el IVA de un producto y vuelve a armar las facturas que esperan aprobación y lo tienen.
export async function changeProductIva(userId: string, provider: string, productId: string, rate: IvaRate | null, now = new Date()) {
  if (rate !== null && !(IVA_RATES as readonly number[]).includes(rate)) return false;
  if (rate !== null && !await database().prepare('SELECT 1 AS found FROM products WHERE user_id=? AND provider=? AND external_product_id=?').bind(userId, provider, productId).first()) return false;
  await setProductIva(userId, provider, productId, rate, now);
  await database().prepare(`DELETE FROM invoices i WHERE i.user_id=? AND i.status='draft' AND i.number IS NULL AND i.provider=?
    AND EXISTS (SELECT 1 FROM order_items oi WHERE oi.user_id=i.user_id AND oi.provider=i.provider AND oi.external_order_id=i.external_order_id AND oi.external_product_id=?)`).bind(userId, provider, productId).run();
  return true;
}
