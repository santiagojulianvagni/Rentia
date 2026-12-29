import { APP_URL, render, type Block, type Email } from './templates';
import { paymentAmount, paymentDay, paymentWhen, type ArrivalNotice, type PaymentNotice } from '../imports';

// Aviso de importaciones: los pagos que vencen en los próximos días, los que ya vencieron y las que tendrían que haber llegado.
const IMPORTS_URL = `${APP_URL}/panel?section=importaciones`;
const hello = (name: string | null) => { const first = (name || '').trim().split(/\s+/)[0]; return first ? `¡Hola, ${first}!` : '¡Hola!'; };
const capital = (text: string) => text.replace(/^./, char => char.toUpperCase());

export function importPaymentsEmail(input: { ownerName: string | null; storeName: string; soon: PaymentNotice[]; overdue: PaymentNotice[]; late?: ArrivalNotice[] }): Email {
  const { soon, overdue, late = [] } = input;
  const blocks: Block[] = [];
  let subject: string, title: string, preheader: string;
  if (soon.length === 1 && !overdue.length) {
    const item = soon[0];
    subject = `${capital(paymentWhen(item))} vence ${item.label.toLowerCase()} de ${item.importName}: ${paymentAmount(item)}`;
    title = `${capital(paymentWhen(item))} vence un pago de tu importación`;
    preheader = `${item.importName} · ${item.label}: ${paymentAmount(item)}.`;
  } else if (soon.length) {
    subject = `Se acercan ${soon.length} pagos de tus importaciones`;
    title = `Se acercan ${soon.length} pagos`;
    preheader = 'Tenelos en cuenta en tu plata disponible.';
  } else if (!overdue.length) {
    subject = late.length === 1 ? `¿Ya llegó ${late[0].importName}? La esperabas el ${paymentDay(late[0].date)}` : `${late.length} importaciones ya tendrían que haber llegado`;
    title = late.length === 1 ? '¿Ya llegó tu importación?' : '¿Ya llegaron tus importaciones?';
    preheader = 'Si llegó, marcala en Rentia. Si se demoró, poné la fecha nueva.';
  } else {
    subject = overdue.length === 1 ? `Venció un pago de ${overdue[0].importName}: ${paymentAmount(overdue[0])}` : `Vencieron ${overdue.length} pagos de tus importaciones`;
    title = overdue.length === 1 ? 'Venció un pago de tu importación' : `Vencieron ${overdue.length} pagos`;
    preheader = 'Si ya los pagaste, marcalos como pagados en Rentia.';
  }
  if (soon.length) {
    blocks.push({ kind: 'p', text: `Estos pagos de las importaciones de ${input.storeName} vencen en los próximos días:` });
    blocks.push({ kind: 'rows', rows: soon.slice(0, 8).map(item => [`${capital(paymentWhen(item))} · ${item.importName} · ${item.label}`, paymentAmount(item)] as [string, string]) });
  }
  if (overdue.length) {
    blocks.push({ kind: 'box', tone: 'warn', title: overdue.length === 1 ? '1 pago vencido' : `${overdue.length} pagos vencidos`, text: 'Pasó la fecha y todavía no están marcados como pagados. Si ya los pagaste, marcalos para que no sigan en tu calendario de plata.' });
    blocks.push({ kind: 'rows', rows: overdue.slice(0, 8).map(item => [`${item.importName} · ${item.label} (era el ${paymentDay(item.date)})`, paymentAmount(item)] as [string, string]) });
  }
  if (late.length) {
    blocks.push({ kind: 'p', text: 'Pasó la fecha de llegada y todavía figuran en camino. Si llegaron, marcalas; si se demoraron, poné la fecha nueva para que tu inventario siga bien.' });
    blocks.push({ kind: 'rows', rows: late.slice(0, 8).map(item => [item.importName, `La esperabas el ${paymentDay(item.date)}`] as [string, string]) });
  }
  return { subject, ...render({
    preheader, eyebrow: 'Importaciones', title, greeting: hello(input.ownerName), blocks,
    cta: { label: 'Ver mis importaciones', url: IMPORTS_URL },
    note: 'Las fechas y los montos son los que cargaste en Rentia. Cada aviso te llega una sola vez.',
  }) };
}
