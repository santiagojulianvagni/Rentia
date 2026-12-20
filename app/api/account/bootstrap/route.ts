import { auth, clerkClient, currentUser } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { getAccount, getAccountByEmail, getSettings, getStoreIdentityByAccount, getStoreIdentityByOrganization, getStoreIdentityByOwner, recordError } from '../../../../db/database';
import { notify, storeName as storeName_ } from '../../../../lib/notifications';
import { createStoreAccount } from '../../../../lib/store-account';
import { welcomeEmail } from '../../../../lib/email/templates';
import { TRIAL_DAYS } from '../../../../lib/plans';
import { hitRateLimit } from '../../../../lib/rate-limit';
import { recordTermsFromRequest } from '../../../../db/terms';

// Onboarding calls this once or twice per sign-up; more than this in ten minutes is not a person.
const BOOTSTRAP_LIMIT={limit:30,windowSeconds:600};

type Details={store?:string;name?:string;phone?:string;acceptTerms:boolean;profile:Record<string,unknown>};
async function readDetails(request:Request):Promise<Details|null> {
  const body=await request.json().catch(()=>({})) as {store?:unknown;name?:unknown;phone?:unknown}|null;
  if (!body||typeof body!=='object'||Array.isArray(body)||[body.store,body.name,body.phone].some(value=>value!==undefined&&typeof value!=='string')) return null;
  const store=(body.store as string|undefined)?.trim(),name=(body.name as string|undefined)?.trim(),phone=body.phone as string|undefined;
  if ((store&&store.length>200)||(name&&name.length>200)||(phone&&phone.length>40)) return null;
  return {store,name,phone,acceptTerms:(body as {acceptTerms?:unknown}).acceptTerms===true,profile:body as Record<string,unknown>};
}

// A store whose identity link points to an organization that still exists in this Clerk
// instance already has an owner: matching its email must never hand it to someone else.
// Only links to organizations that no longer exist (for example, from the development
// instance before moving to production) can be migrated.
async function linkedToLiveOrganization(client:Awaited<ReturnType<typeof clerkClient>>,storeUserId:string) {
  const link=await getStoreIdentityByAccount(storeUserId);
  if (!link) return false;
  try { await client.organizations.getOrganization({organizationId:link.clerk_organization_id}); return true; }
  catch (error) {
    if ((error as {status?:number})?.status===404) return false;
    throw error;
  }
}

async function bootstrap(request:Request) {
  // Pending sessions (no organization yet) are expected here: this creates it.
  const {userId,orgId}=await auth({treatPendingAsSignedOut:false});
  if (!userId) return NextResponse.json({error:'unauthorized'},{status:401});
  // The body is checked before any call to Clerk's API, and every caller is throttled.
  const details=await readDetails(request);
  if (!details) return NextResponse.json({error:'invalid_details'},{status:400});
  const limited=await hitRateLimit({bucket:`bootstrap:${userId}`,...BOOTSTRAP_LIMIT});
  if (!limited.allowed) return NextResponse.json({error:'too_many_requests'},{status:429,headers:{'retry-after':String(limited.retryAfterSeconds)}});

  // Resolve only organizations Clerk confirms this user belongs to. An invited
  // member must join the existing tenant, not accidentally create another one.
  if (orgId) {
    const activeLink=await getStoreIdentityByOrganization(orgId);
    if (activeLink) return NextResponse.json({ok:true,organizationId:orgId,account:await getAccount(activeLink.store_user_id),migrated:true,needsChannels:activeLink.owner_clerk_user_id===userId&&!await getSettings(activeLink.store_user_id)});
  }
  const existingLink=await getStoreIdentityByOwner(userId);
  if (existingLink) {
    const account=await getAccount(existingLink.store_user_id);
    const settings=await getSettings(existingLink.store_user_id);
    return NextResponse.json({ok:true,organizationId:existingLink.clerk_organization_id,account,migrated:true,needsChannels:!settings});
  }

  const client=await clerkClient();
  for (let offset=0;;offset+=100) {
    const memberships=await client.users.getOrganizationMembershipList({userId,limit:100,offset});
    for (const membership of memberships.data) {
      const link=await getStoreIdentityByOrganization(membership.organization.id);
      if (link) return NextResponse.json({ok:true,organizationId:link.clerk_organization_id,account:await getAccount(link.store_user_id),migrated:true,needsChannels:false});
    }
    if (offset+memberships.data.length>=memberships.totalCount||!memberships.data.length) break;
  }

  const clerkUser=await currentUser({treatPendingAsSignedOut:false});
  if (!clerkUser) return NextResponse.json({error:'unauthorized'},{status:401});
  const primary=clerkUser.emailAddresses.find(email=>email.id===clerkUser.primaryEmailAddressId)||clerkUser.emailAddresses[0];
  const primaryEmail=primary?.emailAddress;
  if (!primaryEmail) return NextResponse.json({error:'email_required'},{status:400});

  // An existing store is reconnected by email only when Clerk verified that address, and only
  // if nobody owns that store in this Clerk instance anymore.
  const byEmail=await getAccountByEmail(primaryEmail);
  if (byEmail&&(primary.verification?.status!=='verified'||await linkedToLiveOrganization(client,byEmail.user_id))) return NextResponse.json({error:'store_already_linked'},{status:409});
  const legacyAccount=byEmail;
  const storeName=legacyAccount?.store_name || details.store;
  if (!storeName) return NextResponse.json({error:'store_required'},{status:409});
  // Una tienda nueva se crea solo si la persona tildó que acepta los Términos y la Política de privacidad.
  if (!legacyAccount&&!details.acceptTerms) return NextResponse.json({error:'terms_required'},{status:400});
  const ownerName=details.name || legacyAccount?.owner_name || [clerkUser.firstName,clerkUser.lastName].filter(Boolean).join(' ') || primaryEmail.split('@')[0];
  const phoneDigits=(details.phone||'').trim().replace(/^\+54/,'').replace(/\D/g,'');
  // Validate before creating the organization or persisting an account.
  if (phoneDigits&&(phoneDigits.length<6||phoneDigits.length>13)) return NextResponse.json({error:'invalid_phone'},{status:400});
  if (storeName.length>200||ownerName.length>200) return NextResponse.json({error:'invalid_details'},{status:400});
  const {storeUserId,organizationId}=await createStoreAccount({clerkUserId:userId,email:primaryEmail,storeName,ownerName,storeUserId:legacyAccount?.user_id,profile:details.profile,phoneDigits});
  if (details.acceptTerms) await recordTermsFromRequest(request,{id:storeUserId,clerkUserId:userId},'onboarding');

  // Una tienda que ya existía (por ejemplo, al pasar el inicio de sesión a otra instancia de
  // Clerk) se reconecta por email con todos sus datos y no repite la elección de canales.
  const needsChannels=legacyAccount?!await getSettings(storeUserId):true;
  // Mail de bienvenida solo para tiendas nuevas (una vez por cuenta).
  if (!legacyAccount) await notify(storeUserId,'welcome','account',account=>welcomeEmail({ownerName:account.owner_name,storeName:storeName_(account),trialDays:TRIAL_DAYS}));
  return NextResponse.json({ok:true,organizationId,account:await getAccount(storeUserId),migrated:Boolean(legacyAccount),needsChannels});
}

// Clerk and database failures are logged with the provider's error code, so a
// failed onboarding can be diagnosed from the deployment logs.
export async function POST(request:Request) {
  try { return await bootstrap(request); }
  catch (error) {
    const clerk=(error as {errors?:Array<{code?:string;message?:string}>})?.errors?.[0];
    console.error(JSON.stringify({level:'error',route:'account/bootstrap',message:error instanceof Error?error.message:String(error),clerkCode:clerk?.code,clerkMessage:clerk?.message}));
    await recordError({source:'server',path:'/api/account/bootstrap',message:error instanceof Error?error.message:String(error),detail:clerk?`Clerk ${clerk.code||''}: ${clerk.message||''}`:null}).catch(()=>undefined);
    return NextResponse.json({error:'bootstrap_failed'},{status:500});
  }
}
