import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '../../../../db/admin';
import { listOpenBillingRefunds, listOpenWithdrawals, listRefundHistory } from '../../../../db/billing';
import { closeWithdrawalRequest, executeRefund, markRefundManual, resolveWithdrawalRequest, withdrawalRefunds } from '../../../../lib/billing-refunds';
import { rentiaOwner } from '../../../../server/rentia-owner';

// Devoluciones y pedidos de arrepentimiento: solo los dueños de Rentia, con el mismo control que
// /api/admin/accounts. Ninguna devolución sale sin que un dueño la apruebe acá.
export async function GET() {
  const viewer=await rentiaOwner();
  if (!viewer) return NextResponse.json({error:'forbidden'},{status:403});
  const [refunds,open,closed]=await Promise.all([listOpenBillingRefunds(),listOpenWithdrawals(),listRefundHistory()]);
  const history=closed.map(({resolved_by,...item})=>({...item,by:resolved_by===viewer?'vos':resolved_by}));
  // Qué se devolvería al resolver cada pedido (monto y fecha del cobro), para mostrarlo antes de confirmar.
  const withdrawals=await Promise.all(open.map(async item=>({...item,refund_preview:await withdrawalRefunds(item).catch(()=>null)})));
  return NextResponse.json({refunds,withdrawals,history},{headers:{'cache-control':'no-store'}});
}

const money=(value:number,currency:string)=>`${currency==='USD'?'USD':'$'} ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:currency==='USD'?2:0}).format(value)}`;

const Body=z.object({action:z.enum(['refund','mark_manual','resolve_withdrawal','close_withdrawal']),id:z.number().int().positive()});
const KNOWN=['refund_not_found','withdrawal_not_found','already_resolved','manual_only','provider_cancel_failed'];

export async function POST(request:Request) {
  const actor=await rentiaOwner();
  if (!actor) return NextResponse.json({error:'forbidden'},{status:403});
  if (request.headers.get('origin')!==new URL(request.url).origin) return NextResponse.json({error:'invalid_origin'},{status:403});
  const parsed=Body.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return NextResponse.json({error:'invalid_body'},{status:400});
  const {action,id}=parsed.data;
  try {
    if (action==='refund'||action==='mark_manual') {
      const refund=action==='refund'?await executeRefund(id,actor):await markRefundManual(id,actor);
      if (refund) {
        const amount=money(refund.refund_amount,refund.currency);
        await logAdminAction(actor,action,refund.user_id,action==='mark_manual'?`Marcó como devueltos a mano ${amount}`:refund.status==='done'?`Devolvió ${amount} por Mercado Pago`:`Quiso devolver ${amount} y Mercado Pago no lo hizo`);
      }
      return NextResponse.json({refund});
    }
    if (action==='close_withdrawal') {
      const closed=await closeWithdrawalRequest(id);
      await logAdminAction(actor,action,closed.withdrawal?.user_id??null,`Cerró sin cambios el arrepentimiento ${closed.withdrawal?.code??id}`);
      return NextResponse.json(closed);
    }
    const resolved=await resolveWithdrawalRequest(id,actor);
    const done=resolved.refunds.filter(item=>item.status==='done');
    const pending=resolved.refunds.filter(item=>item.status!=='done');
    const total=(items:typeof done)=>money(items.reduce((sum,item)=>sum+item.refund_amount,0),items[0].currency);
    await logAdminAction(actor,action,resolved.withdrawal?.user_id??null,`Resolvió el arrepentimiento ${resolved.withdrawal?.code??id}${done.length?`: se devolvieron ${total(done)}`:''}${pending.length?`${done.length?' y':':'} quedaron ${total(pending)} por devolver`:''}${resolved.refunds.length?'':', sin cobros para devolver'}`);
    return NextResponse.json(resolved);
  } catch (error) {
    const code=error instanceof Error&&KNOWN.includes(error.message)?error.message:'failed';
    return NextResponse.json({error:code},{status:code.endsWith('not_found')?404:code==='failed'?500:409});
  }
}
