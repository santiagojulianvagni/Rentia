import { APP_URL, render, type Email } from './templates';
import { lastDayText, monthName, nextMonth, type MonthEnd } from '../invoice-list';

// Mails de la facturación ARCA al dueño de la tienda, y el aviso interno de un permiso por aceptar.
const URL = `${APP_URL}/panel?section=facturas`;
const hello = (name: string | null) => { const first = (name || '').trim().split(/\s+/)[0]; return first ? `¡Hola, ${first}!` : '¡Hola!'; };
const pesos = (cents: number) => `$ ${Math.round(cents / 100).toLocaleString('es-AR')}`;
type To = { ownerName: string | null; storeName: string };

export function invoicingProblemEmail(input: To & { title: string; detail: string }): Email {
  return { subject: `La facturación de ${input.storeName} está frenada`, ...render({
    preheader: `${input.title}.`, eyebrow: 'Facturación ARCA', title: 'Tu facturación está frenada', greeting: hello(input.ownerName),
    blocks: [
      { kind: 'p', text: 'Rentia no puede emitir tus facturas hasta que esto se resuelva:' },
      { kind: 'box', tone: 'warn', title: input.title, text: input.detail },
      { kind: 'p', text: 'Tus ventas no se pierden: cuando quede arreglado, se facturan las que quedaron esperando.' },
    ],
    cta: { label: 'Ver cómo arreglarlo', url: URL },
  }) };
}

export function invoicingReviewEmail(input: To & { invoices: Array<{ orderNumber: string; totalCents: number; status: string; statusDetail: string | null; creditDue: boolean }> }): Email {
  const { invoices } = input, one = invoices.length === 1, more = invoices.length - 10;
  return { subject: one ? `La factura de la venta #${invoices[0].orderNumber} necesita que la mires` : `${invoices.length} facturas necesitan que las mires`, ...render({
    preheader: 'Estas no salen solas.', eyebrow: 'Facturación ARCA', title: one ? 'Una factura necesita que la mires' : `${invoices.length} facturas necesitan que las mires`, greeting: hello(input.ownerName),
    blocks: [
      { kind: 'rows', rows: invoices.slice(0, 10).map(item => [item.creditDue ? `Venta #${item.orderNumber} · Se anuló y ya tenía factura` : item.status === 'rejected' ? `Venta #${item.orderNumber} · ARCA la rechazó` : `Venta #${item.orderNumber} · Rentia no la pudo facturar`, pesos(item.totalCents)] as [string, string]) },
      ...(more > 0 ? [{ kind: 'p' as const, text: `Y ${more} más.` }] : []),
      { kind: 'p', text: 'En Rentia te decimos qué pasó con cada una y qué podés hacer.' },
    ],
    cta: { label: 'Ver facturas', url: URL }, note: 'Cada factura se avisa una sola vez.',
  }) };
}

export function invoicingMonthEndEmail(input: To & MonthEnd): Email {
  const month = monthName(input.month), next = monthName(nextMonth(input.month)), one = input.count === 1;
  return { subject: one ? `Te falta facturar 1 venta de ${month}` : `Te falta facturar ${input.count} ventas de ${month}`, ...render({
    preheader: lastDayText(input.daysLeft,month), eyebrow: 'Facturación ARCA', title: one ? `Te falta facturar 1 venta de ${month}` : `Te falta facturar ${input.count} ventas de ${month}`, greeting: hello(input.ownerName),
    blocks: [
      { kind: 'rows', rows: [['Ventas sin facturar', input.count.toLocaleString('es-AR')], ['Total', pesos(input.totalCents)]] },
      { kind: 'p', text: `Si las emitís en ${next}, salen con fecha de ${next}. Para que queden en ${month}, emitilas antes de que termine el mes.` },
    ],
    cta: { label: 'Ver facturas', url: URL }, note: 'Este aviso sale una sola vez por mes.',
  }) };
}

export function permissionWaitingEmail(input: { store: string | null; email: string; name: string; cuit: string }): Email {
  return { subject: `[ARCA] Permiso para aceptar · ${input.store || input.name}`, ...render({
    preheader: 'Una tienda dice que ya dio el permiso y ARCA no lo muestra.', eyebrow: 'Interno', title: 'Permiso de ARCA para revisar', greeting: 'Una tienda tocó «Ya lo hice, verificar» y ARCA todavía no muestra el permiso.',
    blocks: [
      { kind: 'rows', rows: [['Tienda', input.store || '—'], ['Email', input.email], ['Razón social', input.name], ['CUIT', input.cuit]] },
      { kind: 'box', tone: 'warn', title: 'Qué hacer', text: 'Entrá a ARCA con la clave fiscal de la empresa y fijate si hay una designación para aceptar en «Aceptación de designación». Si no aparece nada, la tienda todavía no terminó el trámite.' },
    ],
  }) };
}
