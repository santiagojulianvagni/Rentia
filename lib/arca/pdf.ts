import { deflateSync } from 'node:zlib';
import QRCode from 'qrcode';
import { formatCuit, isoFromArcaDate, qrUrl, type InvoiceLine } from './rules';

// PDF de la factura electrónica (representación impresa, RG 4291 y RG 4892): encabezado con la
// letra, datos del emisor y del comprador, detalle, totales, régimen de transparencia fiscal en la
// Factura B (Ley 27.743), CAE con su vencimiento y el código QR de ARCA.
// Se arma a mano con las fuentes estándar del PDF (Helvetica), sin librerías externas.

// --- Medidas de las fuentes estándar (AFM de Helvetica, en milésimas) ---
const HELVETICA = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const HELVETICA_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
const SPECIAL_WIDTHS: Record<string, number> = { '°': 400, 'º': 365, 'ª': 370, '·': 278, '¿': 611, '¡': 333 };

// Deja el texto en caracteres que las fuentes estándar pueden mostrar (Latin-1).
export function pdfSafe(text: string) {
  return text.replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/•/g, '·').replace(/…/g, '...')
    .replace(/\s+/g, ' ').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
}
export function textWidth(text: string, size: number, bold = false) {
  const table = bold ? HELVETICA_BOLD : HELVETICA;
  let total = 0;
  for (const char of pdfSafe(text)) {
    const code = char.charCodeAt(0);
    if (code >= 32 && code <= 126) { total += table[code - 32]; continue; }
    if (SPECIAL_WIDTHS[char]) { total += SPECIAL_WIDTHS[char]; continue; }
    const base = char.normalize('NFD')[0];
    const baseCode = base.charCodeAt(0);
    total += baseCode >= 32 && baseCode <= 126 ? table[baseCode - 32] : 556;
  }
  return total * size / 1000;
}
// Corta un texto en renglones que entran en el ancho dado.
export function wrapText(text: string, size: number, width: number, bold = false) {
  const words = pdfSafe(text).split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (textWidth(candidate, size, bold) <= width) { current = candidate; continue; }
    if (current) lines.push(current);
    current = word;
    while (textWidth(current, size, bold) > width && current.length > 1) {
      let cut = current.length - 1;
      while (cut > 1 && textWidth(current.slice(0, cut), size, bold) > width) cut--;
      lines.push(current.slice(0, cut));
      current = current.slice(cut);
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

// --- Dibujo ---
type Color = [number, number, number];
const INK: Color = [0.07, 0.11, 0.16], MUTED: Color = [0.38, 0.44, 0.5], LINE: Color = [0.75, 0.79, 0.83], SHADE: Color = [0.94, 0.95, 0.96];
const escapePdf = (text: string) => pdfSafe(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const n = (value: number) => Number(value.toFixed(2)).toString();

class Page {
  ops: string[] = [];
  text(x: number, y: number, value: string, { size = 9, bold = false, color = INK, align = 'left' as 'left' | 'right' | 'center' } = {}) {
    const width = textWidth(value, size, bold);
    const left = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${n(size)} Tf ${color.map(n).join(' ')} rg ${n(left)} ${n(y)} Td (${escapePdf(value)}) Tj ET`);
  }
  rect(x: number, y: number, width: number, height: number, { fill, stroke = LINE, lineWidth = 0.8 }: { fill?: Color; stroke?: Color | null; lineWidth?: number } = {}) {
    const parts = [`${n(lineWidth)} w`];
    if (fill) parts.push(`${fill.map(n).join(' ')} rg`);
    if (stroke) parts.push(`${stroke.map(n).join(' ')} RG`);
    parts.push(`${n(x)} ${n(y)} ${n(width)} ${n(height)} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`);
    this.ops.push(parts.join(' '));
  }
  line(x1: number, y1: number, x2: number, y2: number, color: Color = LINE, width = 0.8) {
    this.ops.push(`${n(width)} w ${color.map(n).join(' ')} RG ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S`);
  }
  raw(op: string) { this.ops.push(op); }
}

function buildPdf(pages: Page[]) {
  const objects: Buffer[] = [];
  const add = (content: Buffer | string) => { objects.push(Buffer.isBuffer(content) ? content : Buffer.from(content, 'latin1')); return objects.length; };
  const catalog = add(''), pagesId = add('');
  const regular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const bold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids: number[] = [];
  for (const page of pages) {
    const stream = deflateSync(Buffer.from(page.ops.join('\n'), 'latin1'));
    const contents = add(Buffer.concat([Buffer.from(`<< /Length ${stream.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'), stream, Buffer.from('\nendstream', 'latin1')]));
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> >> /Contents ${contents} 0 R >>`));
  }
  objects[catalog - 1] = Buffer.from(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`, 'latin1');
  objects[pagesId - 1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map(id => `${id} 0 R`).join(' ')}] /Count ${kids.length} >>`, 'latin1');
  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  let offset = chunks[0].length;
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(offset);
    const chunk = Buffer.concat([Buffer.from(`${index + 1} 0 obj\n`, 'latin1'), object, Buffer.from('\nendobj\n', 'latin1')]);
    chunks.push(chunk); offset += chunk.length;
  });
  const xref = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`, ...offsets.map(value => `${String(value).padStart(10, '0')} 00000 n \n`)].join('');
  chunks.push(Buffer.from(`${xref}trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${offset}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(chunks);
}

// --- Factura ---
export type InvoicePdfData = {
  kind: 'factura' | 'nota_credito';
  letter: 'B' | 'C';
  voucherType: number;
  pointOfSale: number;
  number: number;
  date: string;                  // aaaammdd
  issuer: { name: string; cuit: string; address: string | null; condition: 'monotributo' | 'responsable_inscripto' | 'exento'; grossIncomeId: string | null; activityStart: string | null };
  saleReference: string | null;  // "Tiendanube · venta #1001"
  lines: InvoiceLine[];
  totalCents: number;
  ivaCents: number;
  cae: string;
  caeDue: string;                // aaaammdd
  docType: number;
  docNumber: string;
  associated?: { letter: 'B' | 'C'; pointOfSale: number; number: number; date: string } | null;
  testing: boolean;              // homologación: lleva la leyenda "sin validez fiscal"
};

const CONDITION: Record<InvoicePdfData['issuer']['condition'], string> = { monotributo: 'Responsable Monotributo', responsable_inscripto: 'IVA Responsable Inscripto', exento: 'IVA Sujeto Exento' };
const money = (cents: number) => `${cents < 0 ? '- ' : ''}$ ${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(cents) / 100)}`;
const quantity = (value: number) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 }).format(value);
const day = (value: string) => { const iso = value.length === 8 ? isoFromArcaDate(value) : value.slice(0, 10); return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`; };
const pad = (value: number, size: number) => String(value).padStart(size, '0');
export const voucherCode = (pointOfSale: number, number: number) => `${pad(pointOfSale, 5)}-${pad(number, 8)}`;
export const voucherName = (kind: InvoicePdfData['kind'], letter: string) => `${kind === 'factura' ? 'Factura' : 'Nota de crédito'} ${letter}`;

const PAGE_W = 595.28, M = 34, W = PAGE_W - 2 * M;
const COLS = { description: M + 8, quantity: M + 330, unit: M + 425, amount: M + W - 8 };
const ROW_SIZE = 8.5, ROW_LEADING = 11;

function header(page: Page, data: InvoicePdfData, pageNumber: number, pageCount: number) {
  const top = 812;
  page.rect(M, top - 18, W, 18);
  page.text(PAGE_W / 2, top - 12.5, 'ORIGINAL', { size: 9, bold: true, align: 'center' });
  if (pageCount > 1) page.text(M + W - 8, top - 12.5, `Hoja ${pageNumber} de ${pageCount}`, { size: 7.5, color: MUTED, align: 'right' });
  const boxTop = top - 18, boxBottom = boxTop - 128;
  page.rect(M, boxBottom, W, boxTop - boxBottom);
  page.line(PAGE_W / 2, boxBottom, PAGE_W / 2, boxTop - 46);
  // Letra del comprobante.
  page.rect(PAGE_W / 2 - 22, boxTop - 46, 44, 46, { fill: [1, 1, 1] });
  page.text(PAGE_W / 2, boxTop - 31, data.letter, { size: 26, bold: true, align: 'center' });
  page.text(PAGE_W / 2, boxTop - 41.5, `COD. ${pad(data.voucherType, 3)}`, { size: 6.5, bold: true, align: 'center' });
  // Emisor.
  let y = boxTop - 24;
  for (const line of wrapText(data.issuer.name, 13, 225, true).slice(0, 2)) { page.text(M + 10, y, line, { size: 13, bold: true }); y -= 15; }
  y -= 4;
  const left = (label: string, value: string) => {
    const lines = wrapText(`${label}: ${value}`, 8, 235);
    lines.slice(0, 2).forEach((line, index) => {
      if (index === 0) { page.text(M + 10, y, `${label}:`, { size: 8, bold: true }); page.text(M + 10 + textWidth(`${label}: `, 8, true), y, line.slice(label.length + 2), { size: 8 }); }
      else page.text(M + 10, y, line, { size: 8 });
      y -= 11;
    });
  };
  left('Razón social', data.issuer.name);
  left('Domicilio comercial', data.issuer.address || '-');
  left('Condición frente al IVA', CONDITION[data.issuer.condition]);
  // Comprobante.
  const x = PAGE_W / 2 + 30;
  page.text(x, boxTop - 24, data.kind === 'factura' ? 'FACTURA' : 'NOTA DE CRÉDITO', { size: 16, bold: true });
  let ry = boxTop - 42;
  const right = (label: string, value: string, strong = false) => {
    page.text(x, ry, `${label}:`, { size: 8, bold: true });
    page.text(x + textWidth(`${label}: `, 8, true), ry, value, { size: 8, bold: strong });
    ry -= 11.5;
  };
  page.text(x, ry, 'Punto de venta:', { size: 8, bold: true });
  page.text(x + textWidth('Punto de venta: ', 8, true), ry, pad(data.pointOfSale, 5), { size: 8, bold: true });
  page.text(x + 120, ry, 'Comp. Nro:', { size: 8, bold: true });
  page.text(x + 120 + textWidth('Comp. Nro: ', 8, true), ry, pad(data.number, 8), { size: 8, bold: true });
  ry -= 11.5;
  right('Fecha de emisión', day(data.date));
  right('CUIT', formatCuit(data.issuer.cuit));
  right('Ingresos Brutos', data.issuer.grossIncomeId || formatCuit(data.issuer.cuit));
  right('Fecha de inicio de actividades', data.issuer.activityStart ? day(data.issuer.activityStart) : '-');
  // Comprador.
  const buyerTop = boxBottom - 6, buyerBottom = buyerTop - (data.associated ? 50 : 38);
  page.rect(M, buyerBottom, W, buyerTop - buyerBottom);
  let by = buyerTop - 14;
  const identified = data.docType !== 99 && data.docNumber !== '0';
  page.text(M + 10, by, identified ? `${data.docType === 80 ? 'CUIT' : data.docType === 86 ? 'CUIL' : 'DNI'}:` : 'Destinatario:', { size: 8, bold: true });
  page.text(M + 10 + textWidth(identified ? 'DNI: ' : 'Destinatario: ', 8, true), by, identified ? data.docNumber : 'A CONSUMIDOR FINAL', { size: 8 });
  if (data.saleReference) page.text(M + W - 10, by, data.saleReference, { size: 8, color: MUTED, align: 'right' });
  by -= 12;
  page.text(M + 10, by, 'Condición frente al IVA:', { size: 8, bold: true });
  page.text(M + 10 + textWidth('Condición frente al IVA: ', 8, true), by, 'Consumidor Final', { size: 8 });
  page.text(M + W - 10, by, 'Condición de venta: Contado', { size: 8, color: MUTED, align: 'right' });
  if (data.associated) {
    by -= 12;
    page.text(M + 10, by, 'Comprobante asociado:', { size: 8, bold: true });
    page.text(M + 10 + textWidth('Comprobante asociado: ', 8, true), by, `${voucherName('factura', data.associated.letter)} ${voucherCode(data.associated.pointOfSale, data.associated.number)} del ${day(data.associated.date)}`, { size: 8 });
  }
  // Encabezado del detalle.
  const tableTop = buyerBottom - 8;
  page.rect(M, tableTop - 18, W, 18, { fill: SHADE });
  const th = tableTop - 12;
  page.text(COLS.description, th, 'Descripción', { size: 8, bold: true });
  page.text(COLS.quantity, th, 'Cantidad', { size: 8, bold: true, align: 'right' });
  page.text(COLS.unit, th, 'Precio unitario', { size: 8, bold: true, align: 'right' });
  page.text(COLS.amount, th, 'Importe', { size: 8, bold: true, align: 'right' });
  return tableTop - 18;
}

async function footer(page: Page, data: InvoicePdfData, isLast: boolean, tableBottom: number) {
  // Totales (solo en la última hoja).
  let y = 196;
  if (isLast) {
    page.line(M, tableBottom, M + W, tableBottom);
    page.rect(M + W - 230, y - 4, 230, 26, { fill: SHADE });
    page.text(M + W - 220, y + 5, 'Importe total', { size: 10.5, bold: true });
    page.text(M + W - 10, y + 5, money(data.totalCents), { size: 12, bold: true, align: 'right' });
    if (data.letter === 'B') {
      // Ley 27.743: en la Factura B a consumidor final se informa el IVA contenido.
      page.rect(M, y - 4, W - 240, 40, { stroke: LINE });
      page.text(M + 10, y + 22, 'Régimen de Transparencia Fiscal al Consumidor (Ley 27.743)', { size: 7.5, bold: true });
      page.text(M + 10, y + 10, `IVA contenido: ${money(data.ivaCents)}`, { size: 8 });
      page.text(M + 10, y, 'Otros impuestos nacionales indirectos: $ 0,00', { size: 8 });
    }
  }
  // CAE y QR.
  page.line(M, 150, M + W, 150);
  const qr = QRCode.create(qrUrl({ date: data.date, cuit: data.issuer.cuit, pointOfSale: data.pointOfSale, voucherType: data.voucherType, number: data.number, totalCents: data.totalCents, docType: data.docType, docNumber: data.docNumber, cae: data.cae }), { errorCorrectionLevel: 'M' });
  const size = qr.modules.size, box = 104, cell = box / (size + 8), qx = M, qy = 36;
  page.rect(qx, qy, box, box, { fill: [1, 1, 1], stroke: null });
  const squares: string[] = [];
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    if (qr.modules.get(row, col)) squares.push(`${n(qx + (col + 4) * cell)} ${n(qy + box - (row + 5) * cell)} ${n(cell + 0.02)} ${n(cell + 0.02)} re`);
  }
  page.raw(`0 0 0 rg ${squares.join(' ')} f`);
  page.text(qx + box + 12, 118, 'Comprobante autorizado', { size: 10, bold: true });
  page.text(qx + box + 12, 104, 'Podés verificarlo escaneando el código QR con la cámara.', { size: 7.5, color: MUTED });
  page.text(M + W, 118, `CAE N°: ${data.cae}`, { size: 9.5, bold: true, align: 'right' });
  page.text(M + W, 104, `Fecha de vto. de CAE: ${day(data.caeDue)}`, { size: 8.5, align: 'right' });
  page.text(M + W, 40, 'Comprobante emitido con Rentia · rentiaapp.com', { size: 6.5, color: MUTED, align: 'right' });
  if (data.testing) {
    page.raw('q 0.86 0.2 0.2 rg 0.5 w');
    page.text(PAGE_W / 2, 160, 'COMPROBANTE DE PRUEBA (HOMOLOGACIÓN DE ARCA) - SIN VALIDEZ FISCAL', { size: 9, bold: true, color: [0.75, 0.15, 0.15], align: 'center' });
    page.raw('Q');
  }
}

export async function invoicePdf(data: InvoicePdfData) {
  // Cada producto puede ocupar varios renglones; se reparten en hojas.
  // Los productos van a precio de lista y el descuento en un renglón aparte, como lo vio el comprador.
  const listed = data.lines.map(line => { const list = line.listTotal ?? line.total; return { ...line, total: list, unitPrice: line.quantity ? list / line.quantity : list }; });
  const discountCents = data.lines.reduce((acc, line) => acc + Math.round((line.listTotal ?? line.total) * 100) - Math.round(line.total * 100), 0);
  if (discountCents > 0) {
    // Va después de los productos y antes del envío.
    const at = listed.length && listed.at(-1)!.description === 'Envío' ? listed.length - 1 : listed.length;
    listed.splice(at, 0, { description: 'Descuento', quantity: 1, unitPrice: -discountCents / 100, total: -discountCents / 100, listTotal: -discountCents / 100, ivaRate: null });
  }
  const rows = listed.map(line => ({ line, text: wrapText(line.description, ROW_SIZE, COLS.quantity - COLS.description - 60) }));
  const pages: Page[] = [];
  // Renglones disponibles: en la última hoja hay que dejar lugar para los totales.
  const firstBaseline = (data.associated ? 584 : 596) - 13, lastLimit = 250, otherLimit = 172;
  const height = (row: (typeof rows)[number]) => row.text.length * ROW_LEADING + 6;
  const fits = (from: number, limit: number) => { let y = firstBaseline, to = from; while (to < rows.length && y - height(rows[to]) >= limit) { y -= height(rows[to]); to++; } return to; };
  const pageRows: (typeof rows)[] = [];
  let index = 0;
  while (true) {
    if (fits(index, lastLimit) >= rows.length) { pageRows.push(rows.slice(index)); break; }
    // No entra todo con los totales: esta hoja se llena y el resto sigue en la próxima.
    const to = Math.min(Math.max(index + 1, fits(index, otherLimit)), rows.length - 1 > index ? rows.length - 1 : index + 1);
    pageRows.push(rows.slice(index, to));
    index = to;
    if (index >= rows.length) break;
  }
  for (let pageIndex = 0; pageIndex < pageRows.length; pageIndex++) {
    const page = new Page();
    let y = header(page, data, pageIndex + 1, pageRows.length) - 13;
    for (const { line, text } of pageRows[pageIndex]) {
      text.forEach((part, partIndex) => page.text(COLS.description, y - partIndex * ROW_LEADING, part, { size: ROW_SIZE }));
      page.text(COLS.quantity, y, quantity(line.quantity), { size: ROW_SIZE, align: 'right' });
      page.text(COLS.unit, y, money(Math.round(line.unitPrice * 100)), { size: ROW_SIZE, align: 'right' });
      page.text(COLS.amount, y, money(Math.round(line.total * 100)), { size: ROW_SIZE, align: 'right' });
      y -= text.length * ROW_LEADING + 6;
    }
    await footer(page, data, pageIndex === pageRows.length - 1, y + 2);
    pages.push(page);
  }
  return buildPdf(pages);
}
