import { clerkClient } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { extendTrial, logAdminAction, saveAdminNote } from '../../../../db/admin';
import { getOrCreateSubscription, getStoreIdentityByAccount, listAccountsForAdmin, revokeComplimentaryPlan, setTestAccount } from '../../../../db/database';
import { giftPlan } from '../../../../lib/gift-plan';
import { getPlan, RENTIA_PLANS } from '../../../../lib/plans';
import { isTestAccount } from '../../../../lib/test-accounts';
import { clerkMemberCap } from '../../../../lib/clerk-limits';
import { rentiaOwner } from '../../../../server/rentia-owner';

// Administración de Rentia: ver cuentas, dar o quitar planes sin cargo, alargar pruebas y anotar. Solo los dueños.
export async function GET(request:Request) {
  if (!await rentiaOwner()) return NextResponse.json({error:'forbidden'},{status:403});
  const search=new URL(request.url).searchParams.get('q')||'';
  const accounts=await listAccountsForAdmin(search.slice(0,100));
  // Lugares de equipo acordados: solo para Enterprise (los demás planes tienen un cupo fijo).
  const client=await clerkClient();
  const teamLimits=new Map<string,number|null>();
  await Promise.all(accounts.filter(row=>row.plan_id==='enterprise'&&row.organization_id).slice(0,50).map(async row=>{
    try {
      const organization=await client.organizations.getOrganization({organizationId:row.organization_id!});
      const agreed=organization.privateMetadata.rentiaTeamLimit;
      teamLimits.set(row.user_id,typeof agreed==='number'&&Number.isInteger(agreed)&&agreed>0?agreed:null);
    } catch { teamLimits.set(row.user_id,null); }
  }));
  return NextResponse.json({accounts:accounts.map(row=>({...row,cancel_at_period_end:Boolean(row.cancel_at_period_end),has_charge:Number(row.has_charge)===1,is_test:isTestAccount(row),team_limit:teamLimits.get(row.user_id)??null})),clerkMemberCap:clerkMemberCap()},{headers:{'cache-control':'no-store'}});
}

const dayLabel=(iso:string)=>new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Buenos_Aires',day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(iso));

const Body=z.object({userId:z.string().min(1).max(200),action:z.enum(['grant','revoke','seats','test','extend_trial','note']),planId:z.string().optional(),seats:z.number().int().min(1).max(500).nullable().optional(),test:z.boolean().optional(),days:z.number().int().min(1).max(60).optional(),note:z.string().max(2000).optional()});

export async function POST(request:Request) {
  const actor=await rentiaOwner();
  if (!actor) return NextResponse.json({error:'forbidden'},{status:403});
  if (request.headers.get('origin')!==new URL(request.url).origin) return NextResponse.json({error:'invalid_origin'},{status:403});
  const parsed=Body.safeParse(await request.json().catch(()=>null));
  if (!parsed.success) return NextResponse.json({error:'invalid_body'},{status:400});
  const {userId,action,planId,seats,test,days,note}=parsed.data;
  const subscription=await getOrCreateSubscription(userId);
  if (!subscription) return NextResponse.json({error:'account_not_found'},{status:404});
  const log=(detail:string)=>logAdminAction(actor,action,userId,detail);
  if (action==='test') {
    if (test===undefined) return NextResponse.json({error:'invalid_body'},{status:400});
    await setTestAccount(userId,test);
    await log(test?'La marcó como cuenta de prueba':'La volvió a contar como cliente');
    return NextResponse.json({test});
  }
  if (action==='note') {
    if (note===undefined) return NextResponse.json({error:'invalid_body'},{status:400});
    await saveAdminNote(userId,note,actor);
    await log(note.trim()?'Cambió la nota':'Borró la nota');
    return NextResponse.json({note:note.trim()});
  }
  if (action==='extend_trial') {
    if (days===undefined) return NextResponse.json({error:'invalid_body'},{status:400});
    try {
      const {trial_ends_at:trialEndsAt}=await extendTrial(userId,days);
      await log(`Alargó la prueba ${days} ${days===1?'día':'días'}, hasta el ${dayLabel(trialEndsAt)}`);
      return NextResponse.json({trialEndsAt});
    }
    catch (error) { if (error instanceof Error&&error.message==='trial_not_available') return NextResponse.json({error:error.message},{status:409}); throw error; }
  }
  if (action==='seats') {
    // Lugares de equipo de una tienda Enterprise: se guardan en su organización de Clerk, donde los lee el panel de Equipo.
    if (subscription.plan_id!=='enterprise') return NextResponse.json({error:'not_enterprise'},{status:400});
    if (seats===undefined) return NextResponse.json({error:'invalid_seats'},{status:400});
    const link=await getStoreIdentityByAccount(userId);
    if (!link) return NextResponse.json({error:'store_not_linked'},{status:409});
    const client=await clerkClient();
    await client.organizations.updateOrganizationMetadata(link.clerk_organization_id,{privateMetadata:{rentiaTeamLimit:seats}});
    await log(seats===null?'Quitó los lugares del equipo':`Puso ${seats} ${seats===1?'lugar':'lugares'} en el equipo`);
    return NextResponse.json({teamLimit:seats});
  }
  if (action==='grant') {
    if (!planId||!RENTIA_PLANS.some(plan=>plan.id===planId)||planId==='free') return NextResponse.json({error:'invalid_plan'},{status:400});
    try {
      const result=await giftPlan(userId,planId);
      await log(`Le dio ${getPlan(planId).name} sin cargo${result.canceled?' y se canceló su cobro':''}`);
      return NextResponse.json(result);
    }
    catch (error) { if (error instanceof Error&&error.message==='provider_cancel_failed') return NextResponse.json({error:error.message},{status:409}); throw error; }
  }
  const updated=await revokeComplimentaryPlan(userId);
  if (subscription.provider==='complimentary') await log(`Le quitó ${getPlan(subscription.plan_id).name} sin cargo`);
  return NextResponse.json({subscription:updated});
}
