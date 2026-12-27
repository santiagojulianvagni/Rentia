import { currentUser } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { listOpenBillingRefunds, listOpenWithdrawals, listRefundHistory } from '../../../../db/billing';
import { isRentiaOwnerEmail } from '../../../../lib/billing-checkout';
import { closeWithdrawalRequest, executeRefund, markRefundManual, resolveWithdrawalRequest, withdrawalRefunds } from '../../../../lib/billing-refunds';

// Devoluciones y pedidos de arrepentimiento: solo los dueños de Rentia, con el mismo control que
// /api/admin/accounts. Ninguna devolución sale sin que un dueño la apruebe acá.
async function owner() {
  const user=await currentUser();
  // Solo el email principal y verificado por Clerk cuenta como dueño.
  const primary=user?.emailAddresses.find(item=>item.id===user.primaryEmailAddressId);
  if (!primary||primary.verification?.status!=='verified') return null;
  return isRentiaOwnerEmail(primary.emailAddress)?primary.emailAddress:null;
}

export async function GET() {
  const viewer=await owner();
  if (!viewer) return NextResponse.json({error:'forbidden'},{status:403});
  const [refunds,open,closed]=await Promise.all([listOpenBillingRefunds(),listOpenWithdrawals(),listRefundHistory()]);
  const history=closed.map(({resolved_by,...item})=>({...item,by:resolved_by===viewer?'vos':resolved_by}));
  // Qué se devolvería al resolver cada pedido (monto y fecha del cobro), para mostrarlo antes de confirmar.
  const withdrawals=await Promise.all(open.map(async item=>({...item,refund_preview:await withdrawalRefunds(item).catch(()=>null)})));
  return NextResponse.json({refunds,withdrawals,history},{headers:{'cache-control':'no-store'}});
}

const Body=z.object({action:z.enum(['refund','mark_manual','resolve_withdrawal','close_withdrawal']),id:z.number().int().positive()});
const KNOWN=['refund_not_found','withdrawal_not_found','already_resolved','manual_only','provider_cancel_failed'];

export async function POST(request:Request) {
  const actor=await owner();
  if (!actor) return NextResponse.json({error:'forbidden'},{status:403});
  if (request.headers.get('origin')!==new URL(request.url).origin) return NextResponse.json({error:'invalid_origin'},{status:403});
  const parsed=Body.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return NextResponse.json({error:'invalid_body'},{status:400});
  const {action,id}=parsed.data;
  try {
    if (action==='refund') return NextResponse.json({refund:await executeRefund(id,actor)});
    if (action==='mark_manual') return NextResponse.json({refund:await markRefundManual(id,actor)});
    if (action==='close_withdrawal') return NextResponse.json(await closeWithdrawalRequest(id));
    return NextResponse.json(await resolveWithdrawalRequest(id,actor));
  } catch (error) {
    const code=error instanceof Error&&KNOWN.includes(error.message)?error.message:'failed';
    return NextResponse.json({error:code},{status:code.endsWith('not_found')?404:code==='failed'?500:409});
  }
}
