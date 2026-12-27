import { NextResponse } from 'next/server';
import { getStoreDetail } from '../../../../db/admin';
import { getAccount, getOrderQuota } from '../../../../db/database';
import { rentiaOwner } from '../../../../server/rentia-owner';

// Ficha de una tienda (cobros, mails, última lectura, órdenes del mes y notas): solo los dueños de Rentia.
export async function GET(request:Request) {
  if (!await rentiaOwner()) return NextResponse.json({error:'forbidden'},{status:403});
  const id=new URL(request.url).searchParams.get('id')||'';
  if (!id||id.length>200||!await getAccount(id)) return NextResponse.json({error:'account_not_found'},{status:404});
  const [detail,quota]=await Promise.all([getStoreDetail(id),getOrderQuota(id)]);
  return NextResponse.json({...detail,orders:{used:quota.used,limit:quota.limit,skipped:quota.skippedThisMonth}},{headers:{'cache-control':'no-store'}});
}
