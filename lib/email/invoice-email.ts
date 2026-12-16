import type { Email } from './templates';

// Mail al comprador con su factura en PDF. Lo manda Rentia en nombre de la tienda: va con el
// nombre de la tienda y sin la marca de Rentia arriba (solo una línea al pie).

const esc = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const money = (cents: number) => `$ ${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100)}`;
const day = (value: string) => `${value.slice(6, 8)}/${value.slice(4, 6)}/${value.slice(0, 4)}`;

export type InvoiceEmailInput = {
  storeName: string;
  kind: 'factura' | 'nota_credito';
  voucher: string;          // "Factura B 00005-00000042"
  date: string;             // aaaammdd
  totalCents: number;
  orderNumber: string | null;
  testing: boolean;
};

export function invoiceEmail(input: InvoiceEmailInput): Email {
  const store = input.storeName.trim() || 'la tienda';
  const isInvoice = input.kind === 'factura';
  const subject = `${input.testing ? '[PRUEBA] ' : ''}${isInvoice ? 'Tu factura' : 'Tu nota de crédito'} de ${store}${input.orderNumber ? ` · compra #${input.orderNumber}` : ''}`;
  const intro = isInvoice
    ? `Gracias por tu compra. Te adjuntamos la factura electrónica${input.orderNumber ? ` de tu compra #${input.orderNumber}` : ''}.`
    : `Te adjuntamos la nota de crédito${input.orderNumber ? ` de tu compra #${input.orderNumber}` : ''}, que anula la factura anterior.`;
  const rows: Array<[string, string]> = [['Comprobante', input.voucher], ['Fecha', day(input.date)], ['Total', money(input.totalCents)]];
  const testing = input.testing ? '<p style="margin:0 0 16px;padding:10px 12px;border-radius:8px;background:#fff1f1;color:#9b1c1c;font-size:13px">Este es un comprobante de prueba, sin validez fiscal.</p>' : '';
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f7"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e3e8ed;border-radius:14px">
<tr><td style="padding:28px 28px 8px"><p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#5b6b7b">${esc(store)}</p>
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#0f1b27">${isInvoice ? 'Tu factura' : 'Tu nota de crédito'}</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#2a3b4c">${esc(intro)}</p>${testing}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border-top:1px solid #e3e8ed">${rows.map(([label, value]) => `<tr><td style="padding:10px 0;border-bottom:1px solid #e3e8ed;font-size:14px;color:#6b7c8d">${esc(label)}</td><td align="right" style="padding:10px 0;border-bottom:1px solid #e3e8ed;font-size:14px;font-weight:700;color:#0f1b27">${esc(value)}</td></tr>`).join('')}</table>
<p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#2a3b4c">El PDF está adjunto a este mail. Para cualquier consulta sobre tu compra, comunicate con ${esc(store)}.</p></td></tr>
</table>
<p style="margin:14px 0 0;font-size:11px;color:#8a98a6">Factura emitida por ${esc(store)} con Rentia · rentiaapp.com</p>
</td></tr></table></body></html>`;
  const text = [subject, '', intro, '', ...(input.testing ? ['Este es un comprobante de prueba, sin validez fiscal.', ''] : []), ...rows.map(([label, value]) => `${label}: ${value}`), '',
    `El PDF está adjunto a este mail. Para cualquier consulta sobre tu compra, comunicate con ${store}.`, '', `Factura emitida por ${store} con Rentia · rentiaapp.com`].join('\n');
  return { subject, html, text };
}
