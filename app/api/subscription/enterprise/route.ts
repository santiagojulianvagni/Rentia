import { z } from 'zod';
import { getAccount, getOrCreateSubscription } from '../../../../db/database';
import { monthlyPlanSales, savePlanRequest } from '../../../../db/plan-page';
import { EMAIL_REPLY_TO, sendEmail } from '../../../../lib/email/send';
import { enterpriseRequestEmail } from '../../../../lib/email/templates';
import { argentinaMonth } from '../../../../lib/local-date';
import { finishedMonths, monthsBefore } from '../../../../lib/plan-usage';
import { getPlan } from '../../../../lib/plans';
import { hitRateLimit } from '../../../../lib/rate-limit';
import { HttpError, route } from '../../../../server/http/route';

// Pedir una propuesta de Enterprise: queda anotado en la administración y le llega un mail a Rentia. No cambia el plan.
const text=(max:number)=>z.string().trim().max(max).optional().default('');
export const POST=route({access:'manager',body:z.object({phone:text(40),message:text(600)})},async({user,body})=>{
  const allowed=await hitRateLimit({bucket:`enterprise:${user.id}`,limit:5,windowSeconds:86400});
  if(!allowed.allowed)throw new HttpError(429,'too_many_requests');
  const [account,subscription]=await Promise.all([getAccount(user.id),getOrCreateSubscription(user.id)]);
  if(!account||!subscription)throw new HttpError(404,'account_not_found');
  const askedAt=await savePlanRequest(user.id,body.phone,body.message);
  const now=new Date(),months=finishedMonths(await monthlyPlanSales(user.id,monthsBefore(argentinaMonth(now.toISOString()),11)),now);
  const sent=await sendEmail(EMAIL_REPLY_TO,enterpriseRequestEmail({store:account.store_name,name:account.owner_name,email:user.email||account.email,phone:body.phone,message:body.message,plan:getPlan(subscription.plan_id).name,months:months.map(row=>({month:row.month,sales:row.sales+row.skipped}))}),{idempotencyKey:`enterprise:${user.id}:${askedAt}`,lang:'es',replyTo:user.email||account.email}).catch(()=>({sent:false}));
  return {enterpriseAskedAt:askedAt,emailed:sent.sent};
});
