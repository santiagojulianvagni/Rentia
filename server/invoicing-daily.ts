import { claimEmail, finishEmail, getAccount, releaseEmail } from '../db/database';
import { invoicingMonthEndEmail, invoicingProblemEmail, invoicingReviewEmail, permissionWaitingEmail } from '../lib/email/invoicing-email';
import { EMAIL_REPLY_TO, sendEmail } from '../lib/email/send';
import { notify, notifyMany, storeName, type Sender } from '../lib/notifications';
import { activeInvoicingUsers, getArcaSettings, runInvoicing, verifyArcaSettings, type ArcaServices } from './arca-invoicing';
import { invoiceList, invoicingNotice } from './arca-view';

// Avisos por mail de la facturación: si se frenó (uno por corte), las que ARCA rechazó o hay que mirar (cada una se
// avisa una vez) y, sobre el fin de mes, las ventas que falta facturar (uno por mes).
export async function invoicingMails(userId: string, options: { now?: Date; send?: Sender } = {}) {
  const now = options.now ?? new Date(), send = options.send ?? sendEmail, settings = await getArcaSettings(userId), notice = await invoicingNotice(userId, now);
  if (!settings || !notice) return 0;
  let sent = 0;
  const count = (result: { sent: boolean }) => { if (result.sent) sent++; };
  if (notice.problem) {
    const problem = notice.problem;
    count(await notify(userId, 'invoicing_problem', settings.problemSince ?? settings.cuit, account => invoicingProblemEmail({ ownerName: account.owner_name, storeName: storeName(account), ...problem }), send));
  }
  if (notice.review) {
    // Las dudosas de Mercado Libre se ven en el panel; por mail va lo que ARCA rechazó, lo que Rentia no puede hacer y lo anulado.
    const { invoices } = await invoiceList(userId, { tab: 'review' }), rows = invoices.filter(item => item.status !== 'draft').map(item => ({ ...item, ref: `${item.id}${item.creditDue ? ':anulada' : ''}` }));
    count(await notifyMany(userId, rows.map(item => ({ kind: 'invoicing_review', ref: item.ref })), (account, fresh) => {
      const list = rows.filter(item => fresh.some(key => key.ref === item.ref));
      return list.length ? invoicingReviewEmail({ ownerName: account.owner_name, storeName: storeName(account), invoices: list }) : null;
    }, send));
  }
  if (notice.monthEnd) {
    const end = notice.monthEnd;
    count(await notify(userId, 'invoicing_month_end', end.month, account => invoicingMonthEndEmail({ ownerName: account.owner_name, storeName: storeName(account), ...end }), send));
  }
  return sent;
}

// Tarea diaria. Si a una tienda se le había cortado, primero prueba si ya se arregló.
const TIME_LIMIT = 90_000, STORE_LIMIT = 40_000;
export async function dailyInvoicing(now = new Date(), send: Sender = sendEmail) {
  const started = Date.now(), result = { checked: 0, issued: 0, mails: 0, failed: 0 };
  for (const { userId, verified } of await activeInvoicingUsers()) {
    if (Date.now() - started > TIME_LIMIT) break;
    result.checked++;
    try {
      if (!verified) await verifyArcaSettings(userId, now).catch(() => undefined);
      result.issued += (await runInvoicing(userId, now, { budgetMs: Math.min(STORE_LIMIT, TIME_LIMIT - (Date.now() - started)) }))?.issued.authorized ?? 0;
    } catch { result.failed++; }
    result.mails += await invoicingMails(userId, { now, send }).catch(() => 0);
  }
  return result;
}

// Aviso interno: la tienda dice que ya dio el permiso y ARCA no lo muestra; puede faltar aceptarlo del lado de Rentia.
// Uno por tienda y CUIT.
export async function warnPermissionWaiting(userId: string, send: ArcaServices['mail'] = sendEmail) {
  const settings = await getArcaSettings(userId);
  if (settings?.status !== 'delegation_missing') return false;
  const claim = await claimEmail(userId, 'arca_permission_waiting', settings.cuit);
  if (claim === null) return false;
  const account = await getAccount(userId) as { email: string; store_name: string | null } | null;
  const result = await send(EMAIL_REPLY_TO, permissionWaitingEmail({ store: account?.store_name?.trim() || null, email: account?.email || '—', name: settings.businessName, cuit: settings.cuit }), { idempotencyKey: `arca-permission:${userId}:${settings.cuit}`, lang: 'es' });
  if (result.sent) await finishEmail(claim, { status: 'sent', providerId: result.id }); else await releaseEmail(claim);
  return result.sent;
}

