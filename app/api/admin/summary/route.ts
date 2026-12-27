import { NextResponse } from 'next/server';
import { listSummaryPayments, listSummaryRefunds, listSummaryStores } from '../../../../db/admin';
import { businessSummary, recentMonths } from '../../../../lib/admin-summary';
import { officialDollar } from '../../../../lib/billing-checkout';
import { argentinaDayStart } from '../../../../lib/local-date';
import { isTestAccount } from '../../../../lib/test-accounts';
import { rentiaOwner } from '../../../../server/rentia-owner';

// Resumen del negocio y cobros de todas las tiendas: solo los dueños de Rentia.
export async function GET() {
  if (!await rentiaOwner()) return NextResponse.json({error:'forbidden'},{status:403});
  const since=argentinaDayStart(`${recentMonths(new Date()).at(-1)}-01`);
  const [stores,payments,refunds,rate]=await Promise.all([listSummaryStores(),listSummaryPayments(since),listSummaryRefunds(since),officialDollar().catch(()=>null)]);
  return NextResponse.json({
    ...businessSummary({stores,payments,refunds,rate}),
    payments:payments.slice(0,300).map(item=>({...item,is_test:isTestAccount(item)})),
  },{headers:{'cache-control':'no-store'}});
}
