import { database } from '../db/client';
import { listImports } from '../db/database';
import { argentinaDay } from './local-date';
import { importArrivals, importPaymentNotices } from './imports';
import { notifyMany, storeName, type NoticeKey, type Sender } from './notifications';
import { sendEmail } from './email/send';
import { importPaymentsEmail } from './email/import-payments-email';

// Mail de pagos de importaciones (tarea diaria): cada pago se avisa una vez cuando faltan 3 días o
// menos, y otra vez si vence sin marcarse como pagado. También se pregunta, una vez por fecha, por las que ya tendrían
// que haber llegado. Queda registrado en email_log.
export async function importPaymentNoticesFor(userId: string, options: { now?: Date; send?: Sender } = {}) {
  const now = options.now || new Date();
  const imports = await listImports(userId), today = argentinaDay(now.toISOString());
  const { soon, overdue } = importPaymentNotices(imports, today), late = importArrivals(imports, today);
  const keys: NoticeKey[] = [...soon.map(item => ({ kind: 'import_payment_soon', ref: item.ref })), ...overdue.map(item => ({ kind: 'import_payment_overdue', ref: item.ref })), ...late.map(item => ({ kind: 'import_late', ref: item.ref }))];
  if (!keys.length) return { sent: false, reason: 'nothing_new' };
  return notifyMany(userId, keys, (account, fresh) => {
    const isFresh = (kind: string, ref: string) => fresh.some(key => key.kind === kind && key.ref === ref);
    const freshSoon = soon.filter(item => isFresh('import_payment_soon', item.ref));
    const freshOverdue = overdue.filter(item => isFresh('import_payment_overdue', item.ref));
    const freshLate = late.filter(item => isFresh('import_late', item.ref));
    if (!freshSoon.length && !freshOverdue.length && !freshLate.length) return null;
    return importPaymentsEmail({ ownerName: account.owner_name, storeName: storeName(account), soon: freshSoon, overdue: freshOverdue, late: freshLate });
  }, options.send || sendEmail);
}

export async function dailyImportPaymentNotices(now = new Date(), send: Sender = sendEmail) {
  const users = await database().prepare("SELECT DISTINCT user_id FROM imports i WHERE NOT planned AND (EXISTS (SELECT 1 FROM jsonb_array_elements(i.payments) p WHERE (p->>'paid')='false') OR (NOT received AND arrival_date<?))").bind(argentinaDay(now.toISOString())).all<{ user_id: string }>();
  const result = { sent: 0, checked: 0 };
  for (const { user_id: userId } of users.results) {
    result.checked++;
    const sent = await importPaymentNoticesFor(userId, { now, send }).catch(() => ({ sent: false }));
    if (sent.sent) result.sent++;
  }
  return result;
}
