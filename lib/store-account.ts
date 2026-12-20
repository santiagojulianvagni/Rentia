import { clerkClient } from '@clerk/nextjs/server';
import { database } from '../db/client';
import { getOrCreateSubscription, saveAccount, saveAccountContact, saveBusinessProfile, saveStoreIdentityLink } from '../db/database';
import { parseBusinessProfile } from './business-profile';
import { applyClerkMemberLimit } from './clerk-limits';
import { TRIAL_TEAM_SIZE, teamEntitlement } from './plans';

// Personas que Clerk deja tener en la organización de una tienda: las de su plan de Rentia (sin pasar
// el tope de Clerk: ver applyClerkMemberLimit). Así nadie puede sumar gente por fuera de Rentia más
// allá de lo que paga.
export async function storeSeatLimit(storeUserId:string) {
  return teamEntitlement(await getOrCreateSubscription(storeUserId)).limit;
}

// Crea el espacio de una tienda en Rentia para una persona de Clerk: la organización (el equipo),
// la cuenta y el vínculo entre las dos. Si algo falla después de crear la organización, se borra
// para no dejar equipos vacíos.
export async function createStoreAccount(input:{clerkUserId:string;email:string;storeName:string;ownerName:string;storeUserId?:string;profile?:Record<string,unknown>;phoneDigits?:string}) {
  const client=await clerkClient();
  const storeUserId=input.storeUserId||`rentia:${crypto.randomUUID()}`;
  // Una tienda nueva arranca con la prueba gratis; una que ya existía, con su plan.
  const seats=input.storeUserId?await storeSeatLimit(input.storeUserId):TRIAL_TEAM_SIZE;
  const {result:organization}=await applyClerkMemberLimit(seats,maxAllowedMemberships=>client.organizations.createOrganization({name:input.storeName,createdBy:input.clerkUserId,privateMetadata:{storeUserId},maxAllowedMemberships}));
  try {
    await saveAccount({userId:storeUserId,email:input.email.toLowerCase(),name:input.ownerName,store:input.storeName});
    await saveBusinessProfile(storeUserId,parseBusinessProfile(input.profile||{}));
    if (input.phoneDigits) await saveAccountContact({userId:storeUserId,phoneCountry:'AR',phoneNumber:input.phoneDigits,phoneE164:`+54${input.phoneDigits}`});
    await saveStoreIdentityLink({storeUserId,organizationId:organization.id,ownerClerkUserId:input.clerkUserId});
  } catch (error) {
    await client.organizations.deleteOrganization(organization.id).catch(()=>undefined);
    throw error;
  }
  return {storeUserId,organizationId:organization.id};
}

// Cambios de plan (prueba terminada, plan vencido, alta o baja): una vez por día se le pasa a Clerk
// el cupo nuevo de las tiendas cuyo plan cambió en los últimos días. Al invitar desde Rentia el cupo
// también se actualiza en el momento.
export async function syncRecentSeatLimits(now=Date.now(),days=3) {
  const since=new Date(now-days*86400000).toISOString(),until=new Date(now).toISOString();
  const rows=await database().prepare('SELECT l.store_user_id,l.clerk_organization_id FROM store_identity_links l JOIN subscriptions s ON s.user_id=l.store_user_id WHERE s.updated_at>=? OR (s.trial_ends_at>=? AND s.trial_ends_at<=?) LIMIT 500')
    .bind(since,since,until).all<{store_user_id:string;clerk_organization_id:string}>();
  if (!rows.results.length) return {checked:0,updated:0};
  const client=await clerkClient();
  let updated=0;
  for (const row of rows.results) {
    try { const seats=await storeSeatLimit(row.store_user_id);await applyClerkMemberLimit(seats,maxAllowedMemberships=>client.organizations.updateOrganization(row.clerk_organization_id,{maxAllowedMemberships}));updated++; }
    catch { /* la organización ya no existe o Clerk no respondió: se reintenta mañana si sigue en la ventana */ }
  }
  return {checked:rows.results.length,updated};
}
