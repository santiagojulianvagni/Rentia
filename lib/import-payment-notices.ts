import { database } from '../db/client';
import { listImports } from '../db/database';
import { argentinaDay } from './local-date';
import { importPaymentNotices } from './imports';
import { notifyMany, storeName, type NoticeKey, type Sender } from './notifications';
import { sendEmail } from './email/send';
import { importPaymentsEmail } from './email/import-payments-email';

// Mail de pagos de importaciones (tarea diaria): cada pago se avisa una vez cuando faltan 3 días o
// menos, y otra vez si vence sin marcarse como pagado. Queda registrado en email_log.
export async function importPaymentNoticesFor(userId: string, options: { now?: Date; send?: Sender } = {}) {
  const now = options.now || new Date();
  const { soon, overdue } = importPaymentNotices(await listImports(userId), argentinaDay(now.toISOString()));
  const keys: NoticeKey[] = [...soon.map(item => ({ kind: 'import_payment_soon', ref: item.ref })), ...overdue.map(item => ({ kind: 'import_payment_overdue', ref: item.ref }))];
  if (!keys.length) return { sent: false, reason: 'nothing_new' };
  return notifyMany(userId, keys, (account, fresh) => {
    const isFresh = (kind: string, ref: string) => fresh.some(key => key.kind === kind && key.ref === ref);
    const freshSoon = soon.filter(item => isFresh('import_payment_soon', item.ref));
    const freshOverdue = overdue.filter(item => isFresh('import_payment_overdue', item.ref));
    if (!freshSoon.length && !freshOverdue.length) return null;
    return importPaymentsEmail({ ownerName: account.owner_name, storeName: storeName(account), soon: freshSoon, overdue: freshOverdue });
  }, options.send || sendEmail);
}

export async function dailyImportPaymentNotices(now = new Date(), send: Sender = sendEmail) {
  const users = await database().prepare("SELECT DISTINCT user_id FROM imports i WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(i.payments) p WHERE (p->>'paid')='false')").all<{ user_id: string }>();
  const result = { sent: 0, checked: 0 };
  for (const { user_id: userId } of users.results) {
    result.checked++;
    const sent = await importPaymentNoticesFor(userId, { now, send }).catch(() => ({ sent: false }));
    if (sent.sent) result.sent++;
  }
  return result;
}
