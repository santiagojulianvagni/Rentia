import { database } from '../db/client';
import { env } from '../lib/env';
import { claimEmail, finishEmail, releaseEmail } from '../db/database';
import { invoicePdf, voucherCode, voucherName } from '../lib/arca/pdf';
import { invoiceEmail } from '../lib/email/invoice-email';
import { sendEmail } from '../lib/email/send';
import { accessTicket, arcaConfigured, arcaEnvironment, ArcaTimeout, lookupTaxpayer, type ArcaEnvironment, type TicketStore, wsfeClient } from '../lib/arca/client';
import { LEGAL } from '../lib/legal';
import type { TaxpayerInfo } from '../lib/arca/padron';
import { ArcaFault, type ArcaMessage } from '../lib/arca/soap';
import {
  CONSUMIDOR_FINAL, DOC_SIN_IDENTIFICAR, IVA_RATES, looksLikeBusinessBuyer, computeInvoice, fromCents, invoiceDate, InvoiceRuleError, letterFor, toCents, validCuit, cleanCuit, voucherType,
  type InvoiceLine, type IssuerCondition, type IvaBucket, type IvaRate, type VoucherKind,
} from '../lib/arca/rules';

// Facturador: arma los comprobantes de las ventas cobradas y los emite en ARCA de a uno por
// vendedor, porque la numeración es correlativa. Si ARCA no responde a tiempo, nunca se reenvía
// a ciegas: primero se consulta si el comprobante quedó autorizado.
//
// Protecciones contra datos mal cargados:
// - El nombre, el domicilio y la inscripción (monotributo / responsable inscripto / exento) se leen
//   de ARCA con el CUIT, y se vuelven a consultar cada 30 días por si cambiaron.
// - El CUIT se valida (dígito verificador) y ARCA confirma que le dio permiso a Rentia.
// - El punto de venta tiene que existir, estar activo y no usarlo otro sistema.
// - Una venta de Mercado Libre que ya tiene factura cargada no se vuelve a facturar.
// - Arranca en modo manual: el automático se habilita después de AUTO_AFTER facturas aprobadas.
// - Lo que no cierra queda "para revisar" y no se factura.

export const AUTO_AFTER = 3;
const PADRON_MAX_AGE_DAYS = 30;

export type InvoicingChannel = 'tiendanube' | 'shopify' | 'mercadolibre';
export type SettingsStatus = 'pending' | 'verified' | 'delegation_missing' | 'point_of_sale_missing' | 'point_of_sale_shared' | 'taxpayer_problem';
export type ArcaSettings = {
  cuit: string; businessName: string; ivaCondition: IssuerCondition; pointOfSale: number;
  address: string | null; grossIncomeId: string | null; activityStart: string | null; monotributoCategory: string | null; padronCheckedAt: string;
  status: SettingsStatus; statusDetail: string | null; verifiedAt: string | null;
  mode: 'manual' | 'auto'; channels: InvoicingChannel[]; defaultIvaRate: IvaRate; startDate: string; activatedAt: string | null;
};
export type InvoiceStatus = 'draft' | 'pending' | 'issuing' | 'authorized' | 'rejected' | 'needs_review' | 'external';
export type IssuerSnapshot = { name: string; cuit: string; address: string | null; condition: IssuerCondition; grossIncomeId: string | null; activityStart: string | null };
// Cómo le llegó al comprador: por mail, o subida a la venta de Mercado Libre ("uploaded").
export type EmailStatus = 'sent' | 'uploaded' | 'no_email' | 'not_applicable' | 'failed';
export type InvoiceRecord = {
  id: number; provider: string; externalOrderId: string; orderNumber: string | null; kind: VoucherKind; letter: 'B' | 'C';
  voucherType: number; pointOfSale: number; number: number | null; invoiceDate: string | null; saleDate: string;
  totalCents: number; netCents: number; ivaCents: number; iva: IvaBucket[]; lines: InvoiceLine[];
  docType: number; docNumber: string; receiverIvaCondition: number; relatedInvoiceId: number | null;
  status: InvoiceStatus; statusDetail: string | null; cae: string | null; caeDue: string | null;
  observations: ArcaMessage[]; errors: ArcaMessage[]; attempts: number; nextAttemptAt: string | null;
  environment: ArcaEnvironment; cuit: string; issuedAt: string | null; createdAt: string;
  issuer: IssuerSnapshot | null; emailStatus: EmailStatus | null; emailSentAt: string | null; emailError: string | null;
};

const json = <T>(value: unknown, fallback: T): T => {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') { try { return JSON.parse(value) as T; } catch { return fallback; } }
  return value as T;
};
const nullable = (value: unknown) => value === null || value === undefined ? null : String(value);

function settingsRow(row: Record<string, unknown>): ArcaSettings {
  return {
    cuit: String(row.cuit), businessName: String(row.business_name), ivaCondition: row.iva_condition as IssuerCondition,
    pointOfSale: Number(row.point_of_sale), address: nullable(row.address), grossIncomeId: nullable(row.gross_income_id), activityStart: nullable(row.activity_start),
    monotributoCategory: nullable(row.monotributo_category), padronCheckedAt: String(row.padron_checked_at),
    status: row.status as SettingsStatus, statusDetail: nullable(row.status_detail), verifiedAt: nullable(row.verified_at),
    mode: row.mode === 'auto' ? 'auto' : 'manual', channels: json<InvoicingChannel[]>(row.channels, []),
    defaultIvaRate: Number(row.default_iva_rate) as IvaRate, startDate: String(row.start_date), activatedAt: nullable(row.activated_at),
  };
}
const INVOICE_COLUMNS = 'id,provider,external_order_id,order_number,kind,letter,voucher_type,point_of_sale,number,invoice_date,sale_date,total_cents,net_cents,iva_cents,iva,lines,doc_type,doc_number,receiver_iva_condition,related_invoice_id,issuer,status,status_detail,cae,cae_due,observations,errors,attempts,next_attempt_at,environment,cuit,issued_at,created_at,email_status,email_sent_at,email_error';
function invoiceRow(row: Record<string, unknown>): InvoiceRecord {
  return {
    id: Number(row.id), provider: String(row.provider), externalOrderId: String(row.external_order_id), orderNumber: nullable(row.order_number),
    kind: row.kind as VoucherKind, letter: row.letter as 'B' | 'C', voucherType: Number(row.voucher_type), pointOfSale: Number(row.point_of_sale),
    number: row.number === null || row.number === undefined ? null : Number(row.number), invoiceDate: nullable(row.invoice_date), saleDate: String(row.sale_date),
    totalCents: Number(row.total_cents), netCents: Number(row.net_cents), ivaCents: Number(row.iva_cents),
    iva: json<IvaBucket[]>(row.iva, []), lines: json<InvoiceLine[]>(row.lines, []),
    docType: Number(row.doc_type), docNumber: String(row.doc_number), receiverIvaCondition: Number(row.receiver_iva_condition),
    relatedInvoiceId: row.related_invoice_id === null || row.related_invoice_id === undefined ? null : Number(row.related_invoice_id),
    status: row.status as InvoiceStatus, statusDetail: nullable(row.status_detail), cae: nullable(row.cae), caeDue: nullable(row.cae_due),
    observations: json<ArcaMessage[]>(row.observations, []), errors: json<ArcaMessage[]>(row.errors, []),
    attempts: Number(row.attempts), nextAttemptAt: nullable(row.next_attempt_at),
    environment: row.environment as ArcaEnvironment, cuit: String(row.cuit), issuedAt: nullable(row.issued_at), createdAt: String(row.created_at),
    issuer: (() => { const value = json<Partial<IssuerSnapshot>>(row.issuer, {}); return value.cuit ? value as IssuerSnapshot : null; })(),
    emailStatus: nullable(row.email_status) as EmailStatus | null, emailSentAt: nullable(row.email_sent_at), emailError: nullable(row.email_error),
  };
}

// --- Conexiones externas (reemplazables en las pruebas) ---
export const ticketStore: TicketStore = {
  async read(service, environment) {
    const row = await database().prepare('SELECT token,sign,expires_at FROM arca_tickets WHERE service=? AND environment=?').bind(service, environment).first<Record<string, unknown>>();
    return row ? { token: String(row.token), sign: String(row.sign), expiresAt: String(row.expires_at) } : null;
  },
  async write(service, environment, ticket) {
    await database().prepare(`INSERT INTO arca_tickets (service,environment,token,sign,expires_at,updated_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT(service,environment) DO UPDATE SET token=excluded.token,sign=excluded.sign,expires_at=excluded.expires_at,updated_at=excluded.updated_at`)
      .bind(service, environment, ticket.token, ticket.sign, ticket.expiresAt, new Date().toISOString()).run();
  },
};

export type WsfeClient = ReturnType<typeof wsfeClient>;
export type ArcaServices = {
  wsfe(cuit: string): Promise<WsfeClient>;
  padron(cuit: string): Promise<TaxpayerInfo>;
  // ¿La venta ya tiene factura en el canal? (hoy, Mercado Libre) invoiced: sí · clear: no · cart: compra de
  // carrito (una sola factura para varias ventas) · unknown: no se pudo confirmar.
  externalInvoice(userId: string, provider: string, externalOrderId: string): Promise<'invoiced' | 'clear' | 'cart' | 'unknown'>;
  // Sube el PDF a la venta (Mercado Libre se lo avisa al comprador).
  uploadToChannel(userId: string, provider: string, externalOrderId: string, pdf: Buffer, filename: string): Promise<{ ok: true } | { ok: false; reason: string }>;
  // Mail del comprador y si cargó datos de empresa. Se consulta en el momento; no se guarda.
  buyerContact(userId: string, provider: string, externalOrderId: string): Promise<{ email: string | null; identification: string | null; businessName: string | null } | null>;
  mail: typeof sendEmail;
};
const defaultServices: ArcaServices = {
  async wsfe(cuit) { const ticket = await accessTicket(ticketStore); return wsfeClient({ token: ticket.token, sign: ticket.sign, cuit }); },
  async padron(cuit) {
    const taxpayer = await lookupTaxpayer(ticketStore, cuit);
    // El servidor de pruebas de ARCA no tiene los CUIT reales: en modo prueba se usa un contribuyente
    // de prueba (ARCA_TEST_CONDITION elige monotributo o responsable_inscripto).
    if (arcaEnvironment() === 'homologacion' && !taxpayer.condition && taxpayer.problems.join(' ').includes('no existe')) {
      const condition = env.ARCA_TEST_CONDITION === 'responsable_inscripto' ? 'responsable_inscripto' : 'monotributo';
      return { ...taxpayer, name: 'CONTRIBUYENTE DE PRUEBA', active: true, condition, address: 'Domicilio de prueba', problems: [] };
    }
    return taxpayer;
  },
  async externalInvoice(userId, provider, externalOrderId) {
    if (provider !== 'mercadolibre') return 'clear';
    const { meliInvoiceCheck } = await import('../lib/mercadolibre-sync');
    return meliInvoiceCheck(userId, externalOrderId);
  },
  async uploadToChannel(userId, provider, externalOrderId, pdf, filename) {
    if (provider !== 'mercadolibre') return { ok: false, reason: 'not_supported' };
    const { meliUploadFiscalDocument } = await import('../lib/mercadolibre-sync');
    return meliUploadFiscalDocument(userId, externalOrderId, pdf, filename);
  },
  async buyerContact(userId, provider, externalOrderId) {
    if (provider !== 'tiendanube') return null;
    const { tiendanubeOrderContact } = await import('../lib/tiendanube');
    return tiendanubeOrderContact(userId, externalOrderId);
  },
  mail: sendEmail,
};
let services = defaultServices;
export function setArcaServices(next: Partial<ArcaServices> | null) { services = next ? { ...defaultServices, ...next } : defaultServices; }

// Error 600: el vendedor no le delegó la factura a Rentia (o todavía no se aceptó).
const delegationMissing = (messages: ArcaMessage[]) => messages.some(message => message.code === 600 || /relaciones|representad/i.test(message.message));
const describe = (messages: ArcaMessage[]) => messages.map(message => `${message.code}: ${message.message}`).join(' · ') || null;
const CONDITION_LABEL: Record<IssuerCondition, string> = { monotributo: 'monotributista', responsable_inscripto: 'responsable inscripto', exento: 'exento en IVA' };

// --- Datos fiscales del vendedor ---
export async function getArcaSettings(userId: string) {
  const row = await database().prepare('SELECT * FROM arca_settings WHERE user_id=?').bind(userId).first<Record<string, unknown>>();
  return row ? settingsRow(row) : null;
}

async function countAuthorized(userId: string) {
  const row = await database().prepare(`SELECT COUNT(*) AS total FROM invoices WHERE user_id=? AND kind='factura' AND status='authorized'`).bind(userId).first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export type ArcaSettingsInput = {
  cuit: string; pointOfSale: number; mode: 'manual' | 'auto'; channels: InvoicingChannel[]; defaultIvaRate: IvaRate; startDate: string;
  grossIncomeId: string | null; activityStart: string | null; activate?: boolean;
};
export type SaveResult =
  | { ok: true; settings: ArcaSettings; autoBlocked: boolean }
  | { ok: false; code: 'invalid_cuit' | 'taxpayer_problem' | 'invalid_point_of_sale' | 'invalid_iva_rate'; problems: string[] };

// Guarda la configuración. Los datos fiscales salen de ARCA, no de lo que se escribe.
export async function saveArcaSettings(userId: string, input: ArcaSettingsInput, now = new Date()): Promise<SaveResult> {
  const cuit = cleanCuit(input.cuit);
  if (!validCuit(cuit)) return { ok: false, code: 'invalid_cuit', problems: ['El CUIT no es válido. Revisá que tenga los 11 números.'] };
  if (!Number.isInteger(input.pointOfSale) || input.pointOfSale < 1 || input.pointOfSale > 99998) return { ok: false, code: 'invalid_point_of_sale', problems: ['El punto de venta tiene que ser un número entre 1 y 99998.'] };
  if (!(IVA_RATES as readonly number[]).includes(input.defaultIvaRate)) return { ok: false, code: 'invalid_iva_rate', problems: ['La alícuota de IVA no es válida.'] };
  const previous = await getArcaSettings(userId);
  let taxpayer: TaxpayerInfo | null = null;
  if (!previous || previous.cuit !== cuit) {
    taxpayer = await services.padron(cuit);
    if (taxpayer.problems.length || !taxpayer.condition) return { ok: false, code: 'taxpayer_problem', problems: taxpayer.problems.length ? taxpayer.problems : ['No pudimos saber cómo está inscripto este CUIT.'] };
  }
  // El modo automático se habilita recién después de algunas facturas aprobadas a mano.
  const autoBlocked = input.mode === 'auto' && await countAuthorized(userId) < AUTO_AFTER;
  const mode = autoBlocked ? 'manual' : input.mode;
  // Si cambia el CUIT o el punto de venta hay que volver a verificar todo con ARCA.
  const keepStatus = previous && previous.cuit === cuit && previous.pointOfSale === input.pointOfSale;
  const stamp = now.toISOString();
  const name = taxpayer?.name ?? previous!.businessName, condition = taxpayer?.condition ?? previous!.ivaCondition;
  const address = taxpayer ? taxpayer.address : previous!.address, category = taxpayer ? taxpayer.monotributoCategory : previous!.monotributoCategory;
  await database().prepare(`INSERT INTO arca_settings (user_id,cuit,business_name,iva_condition,point_of_sale,address,gross_income_id,activity_start,monotributo_category,padron_checked_at,status,status_detail,verified_at,mode,channels,default_iva_rate,start_date,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,'pending',NULL,NULL,?,?::jsonb,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET cuit=excluded.cuit,business_name=excluded.business_name,iva_condition=excluded.iva_condition,point_of_sale=excluded.point_of_sale,
      address=excluded.address,gross_income_id=excluded.gross_income_id,activity_start=excluded.activity_start,monotributo_category=excluded.monotributo_category,
      padron_checked_at=excluded.padron_checked_at,mode=excluded.mode,channels=excluded.channels,default_iva_rate=excluded.default_iva_rate,start_date=excluded.start_date,updated_at=excluded.updated_at
      ${keepStatus ? '' : ",status='pending',status_detail=NULL,verified_at=NULL"}`)
    .bind(userId, cuit, name, condition, input.pointOfSale, address, input.grossIncomeId, input.activityStart, category, taxpayer ? stamp : previous!.padronCheckedAt,
      mode, JSON.stringify(input.channels), input.defaultIvaRate, input.startDate, stamp, stamp).run();
  // Activar: recién desde acá se arman facturas. Solo con todo verificado en ARCA.
  if (input.activate) {
    const current = await getArcaSettings(userId);
    if (current?.status === 'verified' && input.channels.length) await database().prepare('UPDATE arca_settings SET activated_at=COALESCE(activated_at,?) WHERE user_id=?').bind(stamp, userId).run();
  }
  return { ok: true, settings: (await getArcaSettings(userId))!, autoBlocked };
}

async function setSettingsStatus(userId: string, status: SettingsStatus, detail: string | null, now = new Date()) {
  await database().prepare('UPDATE arca_settings SET status=?,status_detail=?,verified_at=?,updated_at=? WHERE user_id=?')
    .bind(status, detail, status === 'verified' ? now.toISOString() : null, now.toISOString(), userId).run();
}

// Vuelve a leer la inscripción en ARCA si pasaron más de 30 días. Si la tienda cambió (por ejemplo,
// pasó de monotributo a responsable inscripto), los comprobantes sin número quedan para revisar.
export async function refreshTaxpayer(userId: string, now = new Date(), force = false) {
  const settings = await getArcaSettings(userId);
  if (!settings) return null;
  const age = now.getTime() - new Date(settings.padronCheckedAt).getTime();
  if (!force && age < PADRON_MAX_AGE_DAYS * 86_400_000) return settings;
  const taxpayer = await services.padron(settings.cuit);
  const stamp = now.toISOString();
  if (taxpayer.problems.length || !taxpayer.condition) {
    await database().prepare('UPDATE arca_settings SET status=?,status_detail=?,padron_checked_at=?,updated_at=? WHERE user_id=?')
      .bind('taxpayer_problem', taxpayer.problems.join(' ') || 'ARCA no muestra cómo está inscripto este CUIT.', stamp, stamp, userId).run();
    return getArcaSettings(userId);
  }
  const changed = taxpayer.condition !== settings.ivaCondition;
  await database().prepare(`UPDATE arca_settings SET business_name=?,iva_condition=?,address=?,monotributo_category=?,padron_checked_at=?,updated_at=?${changed ? ',status_detail=?' : ''} WHERE user_id=?`)
    .bind(taxpayer.name, taxpayer.condition, taxpayer.address, taxpayer.monotributoCategory, stamp, stamp,
      ...(changed ? [`ARCA muestra que ahora sos ${CONDITION_LABEL[taxpayer.condition]}. Las facturas nuevas salen con la letra que corresponde.`] : []), userId).run();
  if (changed) {
    await database().prepare(`UPDATE invoices SET status='needs_review',status_detail=?,updated_at=? WHERE user_id=? AND status IN ('draft','pending','rejected') AND number IS NULL`)
      .bind(`La inscripción en ARCA cambió (ahora ${CONDITION_LABEL[taxpayer.condition]}). Este comprobante se armó con la anterior: descartalo y se vuelve a armar.`, stamp, userId).run();
  }
  return getArcaSettings(userId);
}

// Mayor número que Rentia usó en ese punto de venta y tipo. Si ARCA tiene uno más alto, el punto
// de venta lo está usando otro sistema y la numeración se mezclaría.
async function ourLastNumber(userId: string, pointOfSale: number, type: number, exceptId = 0) {
  const row = await database().prepare(`SELECT MAX(number) AS last FROM invoices WHERE user_id=? AND point_of_sale=? AND voucher_type=? AND number IS NOT NULL AND status IN ('authorized','issuing') AND id<>?`)
    .bind(userId, pointOfSale, type, exceptId).first<{ last: number | null }>();
  return Number(row?.last ?? 0);
}
const sharedDetail = (pointOfSale: number, number: number) =>
  `El punto de venta ${pointOfSale} ya tiene comprobantes que no hizo Rentia (el último es el ${number}). Creá en ARCA un punto de venta solo para Rentia y cargalo acá.`;

// Comprueba con ARCA el permiso, el punto de venta y que nadie más lo use.
export async function verifyArcaSettings(userId: string, now = new Date()) {
  const settings = await refreshTaxpayer(userId, now);
  if (!settings) return null;
  if (settings.status === 'taxpayer_problem') return settings;
  try {
    const client = await services.wsfe(settings.cuit);
    const { points, errors } = await client.pointsOfSale();
    if (delegationMissing(errors)) {
      await setSettingsStatus(userId, 'delegation_missing', 'ARCA todavía no muestra el permiso para Rentia. Revisá la delegación o esperá unos minutos.', now);
      return getArcaSettings(userId);
    }
    const point = points.find(item => item.number === settings.pointOfSale);
    // En el servidor de pruebas de ARCA los puntos de venta no se registran: sirve cualquier número.
    const testing = arcaEnvironment() === 'homologacion' && !points.length;
    if (!testing && (!point || point.blocked || point.closedAt)) {
      const found = points.filter(item => !item.blocked && !item.closedAt).map(item => item.number);
      await setSettingsStatus(userId, 'point_of_sale_missing', found.length ? `El punto de venta ${settings.pointOfSale} no está activo para facturar por sistema. Los activos son: ${found.join(', ')}.` : `El punto de venta ${settings.pointOfSale} todavía no aparece en ARCA. Si lo creaste hace poco, puede tardar unos días.`, now);
      return getArcaSettings(userId);
    }
    const letter = letterFor(settings.ivaCondition);
    for (const kind of ['factura', 'nota_credito'] as const) {
      const type = voucherType(letter, kind);
      const last = await client.lastAuthorized(settings.pointOfSale, type);
      if (last.number === null) { await setSettingsStatus(userId, delegationMissing(last.errors) ? 'delegation_missing' : 'pending', describe(last.errors), now); return getArcaSettings(userId); }
      if (last.number > await ourLastNumber(userId, settings.pointOfSale, type)) { await setSettingsStatus(userId, 'point_of_sale_shared', sharedDetail(settings.pointOfSale, last.number), now); return getArcaSettings(userId); }
    }
    await setSettingsStatus(userId, 'verified', null, now);
  } catch (error) {
    if (error instanceof ArcaFault && delegationMissing([{ code: 0, message: error.message }])) await setSettingsStatus(userId, 'delegation_missing', error.message, now);
    else throw error;
  }
  return getArcaSettings(userId);
}

// --- Alícuota de IVA por producto ---
export async function setProductIva(userId: string, provider: string, externalProductId: string, rate: IvaRate | null, now = new Date()) {
  if (rate === null) { await database().prepare('DELETE FROM arca_product_iva WHERE user_id=? AND provider=? AND external_product_id=?').bind(userId, provider, externalProductId).run(); return; }
  if (!(IVA_RATES as readonly number[]).includes(rate)) throw new InvoiceRuleError('bad_amount', 'La alícuota de IVA no es válida.');
  await database().prepare(`INSERT INTO arca_product_iva (user_id,provider,external_product_id,rate,updated_at) VALUES (?,?,?,?,?)
    ON CONFLICT(user_id,provider,external_product_id) DO UPDATE SET rate=excluded.rate,updated_at=excluded.updated_at`).bind(userId, provider, externalProductId, rate, now.toISOString()).run();
}

// --- Armado de comprobantes a partir de las ventas ---
type OrderRow = { provider: string; external_order_id: string; order_number: string | null; total: number; discount: number; source_created_at: string };
type SaleLineInput = { description: string; quantity: number; unitPrice: number; ivaRate?: IvaRate };

async function orderLines(userId: string, order: OrderRow): Promise<SaleLineInput[]> {
  const items = await database().prepare(`SELECT oi.name,oi.quantity,oi.unit_price,pi.rate FROM order_items oi
    LEFT JOIN arca_product_iva pi ON pi.user_id=oi.user_id AND pi.provider=oi.provider AND pi.external_product_id=oi.external_product_id
    WHERE oi.user_id=? AND oi.provider=? AND oi.external_order_id=? ORDER BY oi.id`)
    .bind(userId, order.provider, order.external_order_id).all<Record<string, unknown>>();
  return items.results.map(item => ({
    description: String(item.name).slice(0, 200), quantity: Number(item.quantity), unitPrice: Number(item.unit_price),
    ...(item.rate === null || item.rate === undefined ? {} : { ivaRate: Number(item.rate) as IvaRate }),
  }));
}

// Calcula el comprobante de una venta. El envío que pagó el comprador es lo que falta para
// llegar al total cobrado (productos − descuento + envío = total).
export function invoiceFromOrder(settings: Pick<ArcaSettings, 'ivaCondition' | 'defaultIvaRate'>, order: Pick<OrderRow, 'total' | 'discount'>, lines: SaleLineInput[]) {
  const products = lines.reduce((acc, line) => acc + toCents(line.unitPrice * line.quantity), 0);
  const discount = toCents(Math.max(0, Number(order.discount) || 0));
  const total = toCents(Number(order.total) || 0);
  const shipping = total - (products - discount);
  if (shipping < -1) throw new InvoiceRuleError('bad_amount', 'El total cobrado es menor que los productos con descuento. Revisá la venta antes de facturarla.');
  const amounts = computeInvoice(settings.ivaCondition, { lines, discount: fromCents(discount), shipping: fromCents(Math.max(0, shipping)), defaultIvaRate: settings.defaultIvaRate });
  if (Math.abs(amounts.totalCents - total) > 1) throw new InvoiceRuleError('bad_amount', 'Los productos de la venta no suman el total cobrado. Revisala antes de facturarla.');
  return amounts;
}

const ELIGIBLE_ORDERS = (channels: number) => `FROM orders o
  WHERE o.user_id=? AND o.payment_status='paid' AND o.status<>'cancelled' AND o.provider IN (${Array(channels).fill('?').join(',')}) AND o.source_created_at>=?
    AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.user_id=o.user_id AND i.provider=o.provider AND i.external_order_id=o.external_order_id AND i.kind='factura')`;

// Lo que se facturaría al activar: se muestra antes para que la tienda confirme.
export async function previewInvoicing(userId: string, input: { channels: InvoicingChannel[]; startDate: string }) {
  if (!input.channels.length) return { count: 0, totalCents: 0, byChannel: {} as Record<string, number>, oldest: null as string | null };
  const rows = await database().prepare(`SELECT o.provider,COUNT(*) AS count,SUM(o.total) AS total,MIN(o.source_created_at) AS oldest ${ELIGIBLE_ORDERS(input.channels.length)} GROUP BY o.provider`)
    .bind(userId, ...input.channels, input.startDate).all<Record<string, unknown>>();
  let count = 0, totalCents = 0, oldest: string | null = null;
  const byChannel: Record<string, number> = {};
  for (const row of rows.results) {
    count += Number(row.count); totalCents += toCents(Number(row.total ?? 0)); byChannel[String(row.provider)] = Number(row.count);
    const first = nullable(row.oldest); if (first && (!oldest || first < oldest)) oldest = first;
  }
  return { count, totalCents, byChannel, oldest };
}

// Crea los comprobantes de las ventas cobradas que todavía no tienen factura.
export async function queueInvoices(userId: string, now = new Date(), limit = 100) {
  const current = await getArcaSettings(userId);
  if (!current || current.status !== 'verified' || !current.channels.length || !current.activatedAt) return { created: 0, external: 0 };
  const settings = await refreshTaxpayer(userId, now);
  if (!settings || settings.status !== 'verified') return { created: 0, external: 0 };
  const orders = await database().prepare(`SELECT o.provider,o.external_order_id,o.order_number,o.total,o.discount,o.source_created_at ${ELIGIBLE_ORDERS(settings.channels.length)} ORDER BY o.source_created_at LIMIT ?`)
    .bind(userId, ...settings.channels, settings.startDate, limit).all<OrderRow>();
  const letter = letterFor(settings.ivaCondition);
  const environment = arcaEnvironment();
  const issuer: IssuerSnapshot = { name: settings.businessName, cuit: settings.cuit, address: settings.address, condition: settings.ivaCondition, grossIncomeId: settings.grossIncomeId, activityStart: settings.activityStart };
  let created = 0, external = 0;
  for (const order of orders.results) {
    const stamp = now.toISOString();
    let status: InvoiceStatus = settings.mode === 'auto' ? 'pending' : 'draft', detail: string | null = null;
    let amounts: ReturnType<typeof computeInvoice> | null = null;
    // ¿Ya la facturó otro sistema (por ejemplo, el facturador de Mercado Libre)? Si no se puede
    // confirmar, esta venta espera a la próxima pasada: nunca se arriesga una factura doble.
    try {
      const check = await services.externalInvoice(userId, order.provider, order.external_order_id);
      if (check === 'invoiced') { status = 'external'; detail = 'Esta venta ya tiene factura en Mercado Libre (de su facturador o de otro sistema). Rentia no la vuelve a facturar.'; }
      else if (check === 'cart') { status = 'needs_review'; detail = 'Compra de carrito en Mercado Libre: acepta una sola factura para varias ventas. Por ahora facturala por otro medio y marcala como hecha.'; }
      // No se pudo confirmar: se arma, pero espera la aprobación de la tienda aunque esté en automático.
      else if (check === 'unknown') { status = 'draft'; detail = 'No pudimos confirmar en Mercado Libre si esta venta ya tiene factura. Revisalo antes de aprobarla.'; }
    } catch { continue; }
    // Un responsable inscripto no puede hacerle Factura B a una empresa: le corresponde la A, que
    // Rentia todavía no hace. Si el comprador cargó datos de empresa, la venta queda para revisar.
    if (status !== 'external' && letter === 'B') {
      try {
        const contact = await services.buyerContact(userId, order.provider, order.external_order_id);
        if (contact && looksLikeBusinessBuyer(contact.identification, contact.businessName)) { status = 'needs_review'; detail = 'El comprador cargó datos de empresa: puede necesitar Factura A, que Rentia todavía no hace. Facturala por otro medio y marcala como hecha.'; }
      } catch { continue; }
    }
    if (status === 'draft' || status === 'pending') {
      try { amounts = invoiceFromOrder(settings, order, await orderLines(userId, order)); }
      catch (error) { if (!(error instanceof InvoiceRuleError)) throw error; status = 'needs_review'; detail = error.message; }
    }
    const result = await database().prepare(`INSERT INTO invoices (user_id,provider,external_order_id,order_number,kind,letter,voucher_type,point_of_sale,sale_date,total_cents,net_cents,iva_cents,iva,lines,doc_type,doc_number,receiver_iva_condition,issuer,status,status_detail,environment,cuit,created_at,updated_at)
      VALUES (?,?,?,?,'factura',?,?,?,?,?,?,?,?::jsonb,?::jsonb,?,?,?,?::jsonb,?,?,?,?,?,?) ON CONFLICT(user_id,provider,external_order_id,kind) DO NOTHING`)
      .bind(userId, order.provider, order.external_order_id, order.order_number, letter, voucherType(letter, 'factura'), settings.pointOfSale, order.source_created_at,
        amounts?.totalCents ?? toCents(Number(order.total) || 0), amounts?.netCents ?? 0, amounts?.ivaCents ?? 0, JSON.stringify(amounts?.iva ?? []), JSON.stringify(amounts?.lines ?? []),
        DOC_SIN_IDENTIFICAR, '0', CONSUMIDOR_FINAL, JSON.stringify(issuer), status, detail, environment, settings.cuit, stamp, stamp).run();
    if (status === 'external') external += result.meta.changes; else created += result.meta.changes;
  }
  return { created, external };
}

export async function getInvoice(userId: string, id: number) {
  const row = await database().prepare(`SELECT ${INVOICE_COLUMNS} FROM invoices WHERE user_id=? AND id=?`).bind(userId, id).first<Record<string, unknown>>();
  return row ? invoiceRow(row) : null;
}

export async function listInvoices(userId: string, { status, limit = 50, before }: { status?: InvoiceStatus[]; limit?: number; before?: number } = {}) {
  const filters = ['user_id=?'], params: unknown[] = [userId];
  if (status?.length) { filters.push(`status IN (${status.map(() => '?').join(',')})`); params.push(...status); }
  if (before) { filters.push('id<?'); params.push(before); }
  const rows = await database().prepare(`SELECT ${INVOICE_COLUMNS} FROM invoices WHERE ${filters.join(' AND ')} ORDER BY id DESC LIMIT ?`).bind(...params, limit).all<Record<string, unknown>>();
  return rows.results.map(invoiceRow);
}

// El vendedor aprueba borradores (modo manual) o reintenta los rechazados.
export async function approveInvoices(userId: string, ids: number[], now = new Date()) {
  if (!ids.length) return 0;
  const result = await database().prepare(`UPDATE invoices SET status='pending',status_detail=NULL,next_attempt_at=NULL,updated_at=? WHERE user_id=? AND status IN ('draft','rejected') AND id IN (${ids.map(() => '?').join(',')})`)
    .bind(now.toISOString(), userId, ...ids).run();
  return result.meta.changes;
}

// Descarta un comprobante que nunca llegó a ARCA (sin número): la venta se vuelve a armar en la
// próxima pasada con los datos actuales.
export async function discardInvoice(userId: string, id: number) {
  const result = await database().prepare(`DELETE FROM invoices WHERE user_id=? AND id=? AND number IS NULL AND status IN ('draft','pending','rejected','needs_review')`).bind(userId, id).run();
  return result.meta.changes > 0;
}

// La tienda la facturó por otro medio (por ejemplo, una Factura A): Rentia no la toca más.
export async function markInvoiceExternal(userId: string, id: number, now = new Date()) {
  const result = await database().prepare(`UPDATE invoices SET status='external',status_detail='La tienda la facturó por otro medio.',updated_at=? WHERE user_id=? AND id=? AND number IS NULL AND status IN ('draft','pending','rejected','needs_review')`)
    .bind(now.toISOString(), userId, id).run();
  return result.meta.changes > 0;
}

// Nota de crédito por el total de una factura autorizada (por ejemplo, una venta cancelada).
export async function createCreditNote(userId: string, invoiceId: number, now = new Date()) {
  const invoice = await getInvoice(userId, invoiceId);
  if (!invoice || invoice.kind !== 'factura' || invoice.status !== 'authorized') return null;
  const stamp = now.toISOString();
  await database().prepare(`INSERT INTO invoices (user_id,provider,external_order_id,order_number,kind,letter,voucher_type,point_of_sale,sale_date,total_cents,net_cents,iva_cents,iva,lines,doc_type,doc_number,receiver_iva_condition,related_invoice_id,issuer,status,environment,cuit,created_at,updated_at)
    VALUES (?,?,?,?,'nota_credito',?,?,?,?,?,?,?,?::jsonb,?::jsonb,?,?,?,?,?::jsonb,'pending',?,?,?,?) ON CONFLICT(user_id,provider,external_order_id,kind) DO NOTHING`)
    .bind(userId, invoice.provider, invoice.externalOrderId, invoice.orderNumber, invoice.letter, voucherType(invoice.letter, 'nota_credito'), invoice.pointOfSale, stamp,
      invoice.totalCents, invoice.netCents, invoice.ivaCents, JSON.stringify(invoice.iva), JSON.stringify(invoice.lines), invoice.docType, invoice.docNumber, invoice.receiverIvaCondition,
      invoice.id, JSON.stringify(invoice.issuer ?? {}), invoice.environment, invoice.cuit, stamp, stamp).run();
  const row = await database().prepare(`SELECT ${INVOICE_COLUMNS} FROM invoices WHERE user_id=? AND provider=? AND external_order_id=? AND kind='nota_credito'`)
    .bind(userId, invoice.provider, invoice.externalOrderId).first<Record<string, unknown>>();
  return row ? invoiceRow(row) : null;
}

// --- Emisión ---
// Turno de emisión por vendedor: mientras uno emite, nadie más pide número para ese CUIT.
async function claimTurn(userId: string, now: Date, seconds = 90) {
  const result = await database().prepare('UPDATE arca_settings SET issuing_until=? WHERE user_id=? AND (issuing_until IS NULL OR issuing_until<?)')
    .bind(new Date(now.getTime() + seconds * 1000).toISOString(), userId, now.toISOString()).run();
  return result.meta.changes > 0;
}
async function releaseTurn(userId: string) {
  await database().prepare('UPDATE arca_settings SET issuing_until=NULL WHERE user_id=?').bind(userId).run();
}

const JSON_COLUMNS = ['iva', 'lines', 'observations', 'errors'];
async function update(userId: string, id: number, fields: Record<string, unknown>, now: Date) {
  const entries = Object.entries({ ...fields, updated_at: now.toISOString() });
  const sets = entries.map(([key]) => JSON_COLUMNS.includes(key) ? `${key}=?::jsonb` : `${key}=?`).join(',');
  await database().prepare(`UPDATE invoices SET ${sets} WHERE user_id=? AND id=?`).bind(...entries.map(([key, value]) => JSON_COLUMNS.includes(key) ? JSON.stringify(value) : value), userId, id).run();
}

// Fecha más nueva ya autorizada en ese punto de venta y tipo: la próxima no puede ser anterior.
async function lastIssuedDate(userId: string, pointOfSale: number, type: number) {
  const row = await database().prepare(`SELECT MAX(invoice_date) AS last FROM invoices WHERE user_id=? AND point_of_sale=? AND voucher_type=? AND status='authorized'`)
    .bind(userId, pointOfSale, type).first<{ last: string | null }>();
  return row?.last ?? null;
}

const retryDelay = (attempts: number) => Math.min(6 * 3_600_000, 2 ** attempts * 60_000);

export type IssueOutcome = 'authorized' | 'rejected' | 'retry' | 'busy' | 'skipped' | 'blocked' | 'unknown';

export async function issueInvoice(userId: string, invoiceId: number, now = new Date()): Promise<IssueOutcome> {
  if (!await claimTurn(userId, now)) return 'busy';
  try {
    const settings = await getArcaSettings(userId);
    const invoice = await getInvoice(userId, invoiceId);
    if (!settings || settings.status !== 'verified') return 'blocked';
    if (!invoice || !['pending', 'issuing'].includes(invoice.status)) return 'skipped';
    if (invoice.cuit !== settings.cuit || invoice.letter !== letterFor(settings.ivaCondition)) {
      await update(userId, invoice.id, { status: 'needs_review', status_detail: 'Los datos fiscales de la tienda cambiaron después de armar este comprobante. Descartalo y se vuelve a armar.' }, now);
      return 'skipped';
    }
    const client = await services.wsfe(settings.cuit);

    // Un intento anterior quedó sin respuesta: se pregunta a ARCA si ese número quedó autorizado.
    if (invoice.status === 'issuing' && invoice.number) {
      const found = await client.consult(invoice.pointOfSale, invoice.voucherType, invoice.number);
      if (found.found && found.cae) {
        if (Math.abs(found.totalCents - invoice.totalCents) > 1) {
          await update(userId, invoice.id, { status: 'needs_review', status_detail: `ARCA tiene otro comprobante con el número ${invoice.number}. Revisalo antes de seguir.` }, now);
          return 'unknown';
        }
        await update(userId, invoice.id, { status: 'authorized', status_detail: null, cae: found.cae, cae_due: found.caeDue, invoice_date: found.date ?? invoice.invoiceDate, issued_at: now.toISOString(), next_attempt_at: null }, now);
        return 'authorized';
      }
    }

    const last = await client.lastAuthorized(invoice.pointOfSale, invoice.voucherType);
    if (last.number === null) {
      if (delegationMissing(last.errors)) await setSettingsStatus(userId, 'delegation_missing', describe(last.errors), now);
      await update(userId, invoice.id, { status_detail: describe(last.errors), attempts: invoice.attempts + 1, next_attempt_at: new Date(now.getTime() + retryDelay(invoice.attempts)).toISOString() }, now);
      return 'retry';
    }
    // Si ARCA tiene números que Rentia no emitió, otro sistema usa el punto de venta: se frena todo.
    if (last.number > await ourLastNumber(userId, invoice.pointOfSale, invoice.voucherType, invoice.id)) {
      await setSettingsStatus(userId, 'point_of_sale_shared', sharedDetail(invoice.pointOfSale, last.number), now);
      await update(userId, invoice.id, { status: 'pending', number: null, invoice_date: null, status_detail: 'Frenado: el punto de venta lo está usando otro sistema.' }, now);
      return 'blocked';
    }
    const number = last.number + 1;
    const date = invoiceDate(new Date(invoice.saleDate), now, await lastIssuedDate(userId, invoice.pointOfSale, invoice.voucherType));
    let associated;
    if (invoice.kind === 'nota_credito') {
      const original = invoice.relatedInvoiceId ? await getInvoice(userId, invoice.relatedInvoiceId) : null;
      if (!original?.number || !original.invoiceDate) {
        await update(userId, invoice.id, { status: 'needs_review', status_detail: 'No se encontró la factura original de esta nota de crédito.' }, now);
        return 'skipped';
      }
      associated = { type: original.voucherType, pointOfSale: original.pointOfSale, number: original.number, cuit: settings.cuit, date: original.invoiceDate };
    }
    // Se guarda el número antes de pedir el CAE: si la respuesta se pierde, se puede consultar.
    await update(userId, invoice.id, { status: 'issuing', number, invoice_date: date, attempts: invoice.attempts + 1 }, now);
    let result;
    try {
      result = await client.authorize({
        pointOfSale: invoice.pointOfSale, voucherType: invoice.voucherType, number, date,
        docType: invoice.docType, docNumber: invoice.docNumber, totalCents: invoice.totalCents, netCents: invoice.netCents, ivaCents: invoice.ivaCents,
        iva: invoice.iva, receiverIvaCondition: invoice.receiverIvaCondition, associated,
      });
    } catch (error) {
      // Sin respuesta: queda "emitiendo" con su número y en el próximo intento se consulta.
      if (error instanceof ArcaTimeout || (error instanceof ArcaFault && error.code === 'network')) {
        await update(userId, invoice.id, { status_detail: 'ARCA no respondió. Se vuelve a consultar en unos minutos.', next_attempt_at: new Date(now.getTime() + 5 * 60_000).toISOString() }, now);
        return 'retry';
      }
      throw error;
    }
    if (result.result === 'A' && result.cae) {
      await update(userId, invoice.id, { status: 'authorized', status_detail: null, cae: result.cae, cae_due: result.caeDue, observations: result.observations, errors: [], issued_at: now.toISOString(), next_attempt_at: null }, now);
      return 'authorized';
    }
    await update(userId, invoice.id, { status: 'rejected', number: null, invoice_date: null, status_detail: describe([...result.errors, ...result.observations]), observations: result.observations, errors: result.errors, next_attempt_at: null }, now);
    if (delegationMissing(result.errors)) await setSettingsStatus(userId, 'delegation_missing', describe(result.errors), now);
    return 'rejected';
  } catch (error) {
    const invoice = await getInvoice(userId, invoiceId);
    if (invoice && ['pending', 'issuing'].includes(invoice.status)) {
      await update(userId, invoice.id, { status_detail: error instanceof Error ? error.message : 'Error con ARCA', next_attempt_at: new Date(now.getTime() + retryDelay(invoice.attempts)).toISOString(), attempts: invoice.attempts + 1 }, now);
    }
    return 'retry';
  } finally {
    await releaseTurn(userId);
  }
}

// Emite los pendientes del vendedor, en orden, hasta el límite.
export async function processInvoiceQueue(userId: string, now = new Date(), limit = 20) {
  const rows = await database().prepare(`SELECT id FROM invoices WHERE user_id=? AND status IN ('pending','issuing') AND (next_attempt_at IS NULL OR next_attempt_at<=?) ORDER BY id LIMIT ?`)
    .bind(userId, now.toISOString(), limit).all<{ id: number }>();
  const outcomes: Record<IssueOutcome, number> = { authorized: 0, rejected: 0, retry: 0, busy: 0, skipped: 0, blocked: 0, unknown: 0 };
  for (const row of rows.results) {
    const outcome = await issueInvoice(userId, Number(row.id), now);
    outcomes[outcome] += 1;
    if (outcome === 'busy' || outcome === 'retry' || outcome === 'blocked') break;
  }
  return outcomes;
}

// --- PDF y mail al comprador ---
const CHANNEL_LABEL: Record<string, string> = { tiendanube: 'Tiendanube', shopify: 'Shopify', mercadolibre: 'Mercado Libre' };

// PDF de un comprobante autorizado. Se arma cada vez con los datos guardados en el comprobante.
export async function invoicePdfFor(userId: string, id: number) {
  const invoice = await getInvoice(userId, id);
  if (!invoice || invoice.status !== 'authorized' || !invoice.cae || !invoice.caeDue || !invoice.number || !invoice.invoiceDate || !invoice.issuer) return null;
  const original = invoice.kind === 'nota_credito' && invoice.relatedInvoiceId ? await getInvoice(userId, invoice.relatedInvoiceId) : null;
  const pdf = await invoicePdf({
    kind: invoice.kind, letter: invoice.letter, voucherType: invoice.voucherType, pointOfSale: invoice.pointOfSale, number: invoice.number, date: invoice.invoiceDate,
    issuer: invoice.issuer,
    saleReference: invoice.orderNumber ? `${CHANNEL_LABEL[invoice.provider] ?? invoice.provider} · venta #${invoice.orderNumber}` : null,
    lines: invoice.lines, totalCents: invoice.totalCents, ivaCents: invoice.ivaCents, cae: invoice.cae, caeDue: invoice.caeDue,
    docType: invoice.docType, docNumber: invoice.docNumber,
    associated: original?.number && original.invoiceDate ? { letter: original.letter, pointOfSale: original.pointOfSale, number: original.number, date: original.invoiceDate } : null,
    testing: invoice.environment !== 'produccion',
  });
  const name = `${voucherName(invoice.kind, invoice.letter)} ${voucherCode(invoice.pointOfSale, invoice.number)}`;
  return { pdf, filename: `${name.replace(/ /g, '-').replace(/é/g, 'e')}.pdf`, name, invoice };
}

async function setEmailStatus(userId: string, id: number, status: EmailStatus | null, error: string | null, now: Date) {
  await database().prepare('UPDATE invoices SET email_status=?,email_error=?,email_sent_at=?,updated_at=? WHERE user_id=? AND id=?')
    .bind(status, error, status === 'sent' ? now.toISOString() : null, now.toISOString(), userId, id).run();
}

// Manda por mail los comprobantes autorizados que todavía no se mandaron. En Mercado Libre el
// comprador no tiene un mail visible: ahí la factura se sube a la venta (etapa siguiente).
export async function sendInvoiceEmails(userId: string, now = new Date(), limit = 20) {
  return sendEmails(userId, now, limit);
}

// Reenvía el mail de un comprobante ya emitido (por ejemplo, si el comprador no lo encuentra).
export async function resendInvoiceEmail(userId: string, id: number, now = new Date()) {
  const invoice = await getInvoice(userId, id);
  if (!invoice || invoice.status !== 'authorized' || invoice.provider === 'mercadolibre') return false;
  await setEmailStatus(userId, id, null, null, now);
  const outcome = await sendEmails(userId, now, 1, id, `${id}:${now.getTime()}`);
  return outcome.sent > 0;
}

async function sendEmails(userId: string, now: Date, limit: number, onlyId?: number, ref?: string) {
  const rows = await database().prepare(`SELECT id,provider FROM invoices WHERE user_id=? AND status='authorized' AND email_status IS NULL${onlyId ? ' AND id=?' : ''} ORDER BY id LIMIT ?`).bind(userId, ...(onlyId ? [onlyId] : []), limit).all<{ id: number; provider: string }>();
  const store = await database().prepare('SELECT store_name FROM accounts WHERE user_id=?').bind(userId).first<{ store_name: string | null }>();
  const outcome = { sent: 0, skipped: 0, failed: 0, retry: 0 };
  for (const row of rows.results) {
    const id = Number(row.id);
    if (row.provider === 'mercadolibre') {
      const document = await invoicePdfFor(userId, id);
      if (!document) { outcome.skipped++; continue; }
      // Mercado Libre acepta un solo PDF por venta: la nota de crédito no se sube.
      if (document.invoice.kind === 'nota_credito') { await setEmailStatus(userId, id, 'not_applicable', null, now); outcome.skipped++; continue; }
      let upload;
      try { upload = await services.uploadToChannel(userId, 'mercadolibre', document.invoice.externalOrderId, document.pdf, document.filename); }
      catch { outcome.retry++; continue; }
      if (upload.ok || upload.reason === 'already_uploaded') { await setEmailStatus(userId, id, 'uploaded', null, now); outcome.sent++; }
      else if (upload.reason === 'unavailable') outcome.retry++;
      else { await setEmailStatus(userId, id, 'failed', upload.reason === 'forbidden' ? 'Mercado Libre no dio permiso para subir la factura.' : upload.reason, now); outcome.failed++; }
      continue;
    }
    let contact;
    try { contact = await services.buyerContact(userId, row.provider, (await getInvoice(userId, id))!.externalOrderId); }
    catch { outcome.retry++; continue; }
    if (!contact?.email) { await setEmailStatus(userId, id, 'no_email', null, now); outcome.skipped++; continue; }
    const document = await invoicePdfFor(userId, id);
    if (!document) { outcome.skipped++; continue; }
    const claim = await claimEmail(userId, 'invoice', ref ?? String(id));
    if (!claim) { outcome.skipped++; continue; }
    // El nombre con el que el comprador conoce a la tienda; si no hay, la razón social.
    const storeName = store?.store_name?.trim() || document.invoice.issuer?.name || '';
    const result = await services.mail(contact.email, invoiceEmail({
      storeName, kind: document.invoice.kind, voucher: document.name, date: document.invoice.invoiceDate!, totalCents: document.invoice.totalCents,
      orderNumber: document.invoice.orderNumber, testing: document.invoice.environment !== 'produccion',
    }), { idempotencyKey: `invoice-${userId}-${id}`, lang: 'es', attachments: [{ filename: document.filename, content: document.pdf }], fromName: storeName, replyTo: null });
    if (result.sent) {
      await finishEmail(claim, { status: 'sent', providerId: result.id });
      await setEmailStatus(userId, id, 'sent', null, now); outcome.sent++;
    } else if (['not_configured', 'network', 'timeout'].includes(result.reason) || /^resend_(429|5\d\d)/.test(result.reason)) {
      // Algo pasajero: se libera para reintentar en la próxima pasada.
      await releaseEmail(claim); outcome.retry++;
    } else {
      await finishEmail(claim, { status: 'failed', error: result.reason });
      await setEmailStatus(userId, id, 'failed', result.reason, now); outcome.failed++;
    }
  }
  return outcome;
}

// --- Tarea completa: armar, emitir y mandar los mails ---
// Corre después de cada sincronización de ventas, al aprobar y una vez por día.
export async function runInvoicing(userId: string, now = new Date()) {
  const settings = await getArcaSettings(userId);
  if (!settings?.activatedAt) return null;
  const queued = settings.status === 'verified' ? await queueInvoices(userId, now) : { created: 0, external: 0 };
  const issued = await processInvoiceQueue(userId, now);
  const emails = await sendInvoiceEmails(userId, now);
  return { queued, issued, emails };
}

// Para los avisos de ventas nuevas: si la tienda activó la facturación, factura en segundo plano.
export async function invoiceInBackground(userId: string) {
  try { if ((await getArcaSettings(userId))?.activatedAt) await runInvoicing(userId); }
  catch { /* la tarea diaria lo vuelve a intentar */ }
}

export async function activeInvoicingUsers() {
  const rows = await database().prepare("SELECT user_id FROM arca_settings WHERE activated_at IS NOT NULL AND status='verified'").all<{ user_id: string }>();
  return rows.results.map(row => row.user_id);
}

// --- Lo que muestra la pantalla de facturación ---
export async function invoicingView(userId: string, now = new Date()) {
  const settings = await getArcaSettings(userId);
  const integrations = await database().prepare("SELECT DISTINCT provider FROM integrations WHERE user_id=? AND status='connected'").bind(userId).all<{ provider: string }>();
  const connected = integrations.results.map(row => row.provider).filter((provider): provider is InvoicingChannel => ['tiendanube', 'shopify', 'mercadolibre'].includes(provider));
  const invoices = await listInvoices(userId, { limit: 200 });
  const credited = new Set(invoices.filter(item => item.kind === 'nota_credito' && item.relatedInvoiceId).map(item => item.relatedInvoiceId));
  const month = arcaDateOf(now).slice(0, 6);
  const monthRow = await database().prepare(`SELECT COALESCE(SUM(CASE WHEN kind='factura' THEN total_cents ELSE -total_cents END),0) AS total,COUNT(*) AS count FROM invoices WHERE user_id=? AND status='authorized' AND invoice_date LIKE ?`)
    .bind(userId, `${month}%`).first<{ total: number; count: number }>();
  const counts = await database().prepare(`SELECT SUM(CASE WHEN status='draft' THEN 1 ELSE 0 END) AS drafts,SUM(CASE WHEN status IN ('needs_review','rejected') THEN 1 ELSE 0 END) AS review FROM invoices WHERE user_id=?`)
    .bind(userId).first<{ drafts: number | null; review: number | null }>();
  return {
    ready: arcaConfigured(),
    environment: arcaEnvironment(),
    // CUIT que la tienda pone como representante en ARCA: el de la empresa (lib/legal), fijo y separado
    // de ARCA_CUIT (el del certificado, que en pruebas puede ser otro). Nunca se muestra vacío.
    rentiaCuit: LEGAL.taxId.replace(/\D/g, ''),
    rentiaName: LEGAL.company,
    connected: connected.length ? connected : ['tiendanube'] as InvoicingChannel[],
    // CUIT cargado en la configuración inicial: completa el campo mientras el facturador no está configurado.
    suggestedCuit: settings ? null : (await database().prepare('SELECT cuit FROM accounts WHERE user_id=?').bind(userId).first<{ cuit: string | null }>())?.cuit ?? null,
    settings: settings ? (({ padronCheckedAt: _checked, monotributoCategory: _category, ...rest }) => rest)(settings) : null,
    active: Boolean(settings?.activatedAt),
    autoAfter: AUTO_AFTER,
    authorizedCount: await countAuthorized(userId),
    summary: { monthCents: Number(monthRow?.total ?? 0), monthCount: Number(monthRow?.count ?? 0), drafts: Number(counts?.drafts ?? 0), review: Number(counts?.review ?? 0) },
    invoices: invoices.map(item => ({
      id: item.id, provider: item.provider, orderNumber: item.orderNumber, kind: item.kind, letter: item.letter, pointOfSale: item.pointOfSale, number: item.number,
      saleDate: item.saleDate, invoiceDate: item.invoiceDate, totalCents: item.totalCents, ivaCents: item.ivaCents, lines: item.lines,
      status: item.status, statusDetail: item.statusDetail, cae: item.cae, emailStatus: item.emailStatus, hasCreditNote: credited.has(item.id),
    })),
  };
}
const arcaDateOf = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date).replaceAll('-', '');

// Configuración inicial: con el CUIT que escribe la tienda se trae su nombre y cómo está inscripta,
// para no pedirle la condición fiscal a mano. Solo con el certificado de producción: el servidor de
// pruebas de ARCA no tiene los CUIT reales y mostraría a otra persona, así que ahí no se consulta.
export type CuitLookup = { status: 'ok'; name: string; condition: IssuerCondition | null; active: boolean } | { status: 'invalid' | 'not_found' | 'unavailable' | 'off' };
export async function onboardingCuitLookup(cuit: string, options: { configured?: boolean; lookup?: (cuit: string) => Promise<TaxpayerInfo>; timeoutMs?: number } = {}): Promise<CuitLookup> {
  const digits = cleanCuit(cuit);
  if (!validCuit(digits)) return { status: 'invalid' };
  const configured = options.configured ?? (arcaConfigured() && arcaEnvironment() === 'produccion');
  // Sin certificado de producción no se consulta: el CUIT igual se guarda.
  if (!configured) return { status: 'off' };
  const lookup = options.lookup ?? ((value: string) => lookupTaxpayer(ticketStore, value, 'produccion'));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const taxpayer = await Promise.race([
      lookup(digits),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), options.timeoutMs ?? 10_000); }),
    ]);
    if (!taxpayer.name && taxpayer.problems.some(problem => /no existe/i.test(problem))) return { status: 'not_found' };
    if (!taxpayer.name) return { status: 'unavailable' };
    return { status: 'ok', name: taxpayer.name, condition: taxpayer.condition, active: taxpayer.active };
  } catch {
    return { status: 'unavailable' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
