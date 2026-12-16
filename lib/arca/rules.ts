// Reglas del facturador: a partir de una venta arma los importes que pide ARCA (WSFEv1).
// Todo se calcula en centavos enteros para que la suma cierre exacto con el total cobrado.
// Primera etapa: Factura B (responsable inscripto a consumidor final) y Factura C
// (monotributo o exento), con sus notas de crédito. La Factura A queda para después.

export type IssuerCondition = 'monotributo' | 'responsable_inscripto' | 'exento';
export type InvoiceLetter = 'B' | 'C';
export type VoucherKind = 'factura' | 'nota_credito';

// Alícuotas de IVA que ARCA acepta y su código (tabla FEParamGetTiposIva).
export const IVA_RATES = [0, 2.5, 5, 10.5, 21, 27] as const;
export type IvaRate = typeof IVA_RATES[number];
export const IVA_IDS: Record<IvaRate, number> = { 0: 3, 2.5: 9, 5: 8, 10.5: 4, 21: 5, 27: 6 };

// Códigos de comprobante (CbteTipo).
export const VOUCHER_TYPES: Record<InvoiceLetter, Record<VoucherKind, number>> = {
  B: { factura: 6, nota_credito: 8 },
  C: { factura: 11, nota_credito: 13 },
};

// Condición frente al IVA del comprador (obligatoria desde el 1/12/2026, RG 5616).
export const CONSUMIDOR_FINAL = 5;
// Tipo de documento "sin identificar": para ventas a consumidor final por debajo del umbral.
export const DOC_SIN_IDENTIFICAR = 99;
// RG 5700/2025: desde este monto hay que identificar al comprador con DNI o CUIT.
export const IDENTIFICATION_THRESHOLD_ARS = 10_000_000;

export type SaleLine = { description: string; quantity: number; unitPrice: number; ivaRate?: IvaRate };
export type SaleInput = {
  lines: SaleLine[];
  shipping?: number;           // lo que pagó el comprador por el envío (precio final)
  discount?: number;           // descuento total de la venta, en positivo (precio final)
  defaultIvaRate?: IvaRate;    // alícuota de los productos sin una propia (por defecto 21 %)
};

export type IvaBucket = { id: number; rate: IvaRate; base: number; amount: number };
// total: lo que se cobró por el renglón (con su parte del descuento); listTotal: a precio de lista.
export type InvoiceLine = { description: string; quantity: number; unitPrice: number; total: number; listTotal: number; ivaRate: IvaRate | null };
export type InvoiceAmounts = {
  letter: InvoiceLetter;
  totalCents: number;
  netCents: number;            // ImpNeto
  ivaCents: number;            // ImpIVA
  iva: IvaBucket[];            // array Iva (vacío en Factura C)
  lines: InvoiceLine[];        // detalle para el PDF, con el descuento ya repartido
};

export const toCents = (value: number) => Math.round(value * 100);
export const fromCents = (cents: number) => cents / 100;

// Redondeo "mitad al par" (el que usa ARCA) para pasar una fracción de centavo a centavos.
export function roundHalfEven(value: number) {
  const floor = Math.floor(value), diff = value - floor;
  if (Math.abs(diff - 0.5) < 1e-9) return floor % 2 === 0 ? floor : floor + 1;
  return Math.round(value);
}

export function letterFor(condition: IssuerCondition): InvoiceLetter {
  return condition === 'responsable_inscripto' ? 'B' : 'C';
}

export function voucherType(letter: InvoiceLetter, kind: VoucherKind) {
  return VOUCHER_TYPES[letter][kind];
}

// Reparte un monto en centavos según pesos, sin perder ni sumar centavos (método del resto mayor).
export function splitCents(totalCents: number, weights: number[]) {
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map(weight => totalCents * weight / sum);
  const parts = raw.map(Math.floor);
  let rest = totalCents - parts.reduce((acc, part) => acc + part, 0);
  const order = raw.map((value, index) => ({ index, fraction: value - Math.floor(value) })).sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) { if (rest <= 0) break; parts[index] += 1; rest -= 1; }
  return parts;
}

// Separa el IVA de un precio final: neto = total / (1 + alícuota), IVA = el resto.
// Así neto + IVA da exacto el total cobrado y la diferencia con neto × alícuota queda
// dentro de la tolerancia de ARCA (0,01).
export function splitIva(grossCents: number, rate: IvaRate) {
  const netCents = rate === 0 ? grossCents : roundHalfEven(grossCents / (1 + rate / 100));
  return { netCents, ivaCents: grossCents - netCents };
}

export class InvoiceRuleError extends Error {
  code: 'empty_sale' | 'bad_amount' | 'discount_too_big' | 'needs_identification';
  constructor(code: InvoiceRuleError['code'], message: string) { super(message); this.code = code; }
}

export function computeInvoice(condition: IssuerCondition, sale: SaleInput): InvoiceAmounts {
  const letter = letterFor(condition);
  const defaultRate = sale.defaultIvaRate ?? 21;
  const products = sale.lines.filter(line => line.quantity > 0);
  if (!products.length) throw new InvoiceRuleError('empty_sale', 'La venta no tiene productos para facturar.');
  for (const line of products) {
    if (!Number.isFinite(line.unitPrice) || line.unitPrice < 0 || !Number.isFinite(line.quantity)) throw new InvoiceRuleError('bad_amount', `El producto "${line.description}" tiene un precio inválido.`);
  }
  const shippingCents = toCents(Math.max(0, sale.shipping ?? 0));
  const discountCents = toCents(Math.max(0, sale.discount ?? 0));
  const grossLines = products.map(line => toCents(line.unitPrice * line.quantity));
  const productsCents = grossLines.reduce((acc, value) => acc + value, 0);
  if (discountCents > productsCents) throw new InvoiceRuleError('discount_too_big', 'El descuento es mayor que el valor de los productos.');
  // El descuento se reparte entre los productos según lo que vale cada uno.
  const discounts = splitCents(discountCents, grossLines);
  const lines: InvoiceLine[] = products.map((line, index) => {
    const total = grossLines[index] - discounts[index];
    return { description: line.description, quantity: line.quantity, unitPrice: fromCents(Math.round(total / line.quantity)), total: fromCents(total), listTotal: fromCents(grossLines[index]), ivaRate: letter === 'C' ? null : line.ivaRate ?? defaultRate };
  });
  if (shippingCents > 0) lines.push({ description: 'Envío', quantity: 1, unitPrice: fromCents(shippingCents), total: fromCents(shippingCents), listTotal: fromCents(shippingCents), ivaRate: letter === 'C' ? null : 21 });
  const totalCents = lines.reduce((acc, line) => acc + toCents(line.total), 0);
  if (totalCents <= 0) throw new InvoiceRuleError('bad_amount', 'El total a facturar tiene que ser mayor a cero.');
  if (totalCents >= IDENTIFICATION_THRESHOLD_ARS * 100) throw new InvoiceRuleError('needs_identification', 'Desde $10.000.000 hay que identificar al comprador con DNI o CUIT. Esta venta se factura a mano.');

  if (letter === 'C') return { letter, totalCents, netCents: totalCents, ivaCents: 0, iva: [], lines };

  // Factura B: el IVA va discriminado por alícuota en el pedido a ARCA.
  const byRate = new Map<IvaRate, number>();
  for (const line of lines) byRate.set(line.ivaRate as IvaRate, (byRate.get(line.ivaRate as IvaRate) ?? 0) + toCents(line.total));
  const iva = [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([rate, gross]) => {
    const { netCents, ivaCents } = splitIva(gross, rate);
    return { id: IVA_IDS[rate], rate, base: netCents, amount: ivaCents };
  });
  const netCents = iva.reduce((acc, bucket) => acc + bucket.base, 0);
  const ivaCents = iva.reduce((acc, bucket) => acc + bucket.amount, 0);
  return { letter, totalCents, netCents, ivaCents, iva, lines };
}

// Fecha en formato de ARCA (aaaammdd), en hora argentina.
export function arcaDate(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  return parts.replaceAll('-', '');
}
export const isoFromArcaDate = (value: string) => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;

// Para productos, ARCA acepta fechas de hasta 5 días antes de hoy, sin cambiar de mes
// y nunca anteriores al último comprobante emitido.
export function invoiceDate(saleDate: Date, today: Date, lastIssued: string | null) {
  const todayValue = arcaDate(today);
  const earliest = arcaDate(new Date(today.getTime() - 5 * 86_400_000));
  const monthStart = `${todayValue.slice(0, 6)}01`;
  let value = arcaDate(saleDate);
  if (value > todayValue) value = todayValue;
  if (value < earliest) value = earliest;
  if (value < monthStart) value = monthStart;
  if (lastIssued && value < lastIssued) value = lastIssued > todayValue ? todayValue : lastIssued;
  return value;
}

// Contenido del código QR obligatorio (RG 4892), versión 1 de la especificación de ARCA.
export type QrData = { date: string; cuit: string; pointOfSale: number; voucherType: number; number: number; totalCents: number; docType: number; docNumber: string; cae: string };
export function qrUrl(data: QrData) {
  const payload = {
    ver: 1,
    fecha: isoFromArcaDate(data.date),
    cuit: Number(data.cuit),
    ptoVta: data.pointOfSale,
    tipoCmp: data.voucherType,
    nroCmp: data.number,
    importe: fromCents(data.totalCents),
    moneda: 'PES',
    ctz: 1,
    tipoDocRec: data.docType,
    nroDocRec: Number(data.docNumber),
    tipoCodAut: 'E',
    codAut: Number(data.cae),
  };
  return `https://www.arca.gob.ar/fe/qr/?p=${Buffer.from(JSON.stringify(payload)).toString('base64')}`;
}

// CUIT válido: 11 dígitos con dígito verificador (módulo 11).
export function validCuit(value: string) {
  const digits = value.replace(/\D/g, '');
  if (!/^\d{11}$/.test(digits)) return false;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((acc, weight, index) => acc + weight * Number(digits[index]), 0);
  let check = 11 - (sum % 11);
  if (check === 11) check = 0;
  if (check === 10) return false;
  return check === Number(digits[10]);
}
export const cleanCuit = (value: string) => value.replace(/\D/g, '');
export const formatCuit = (value: string) => { const d = cleanCuit(value); return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : value; };

// ¿El comprador cargó datos de empresa? (CUIT de persona jurídica o razón social). Puede necesitar
// Factura A, que Rentia todavía no hace: esa venta queda para revisar en lugar de salir como B.
export function looksLikeBusinessBuyer(identification: string | null, businessName: string | null) {
  if (businessName && businessName.trim()) return true;
  const digits = cleanCuit(identification ?? '');
  return digits.length === 11 && validCuit(digits) && ['30', '33', '34'].includes(digits.slice(0, 2));
}
