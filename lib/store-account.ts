import { clerkClient } from '@clerk/nextjs/server';
import { saveAccount, saveAccountContact, saveBusinessProfile, saveStoreIdentityLink } from '../db/database';
import { parseBusinessProfile } from './business-profile';

// Crea el espacio de una tienda en Rentia para una persona de Clerk: la organización (el equipo),
// la cuenta y el vínculo entre las dos. Si algo falla después de crear la organización, se borra
// para no dejar equipos vacíos.
export async function createStoreAccount(input:{clerkUserId:string;email:string;storeName:string;ownerName:string;storeUserId?:string;profile?:Record<string,unknown>;phoneDigits?:string}) {
  const client=await clerkClient();
  const storeUserId=input.storeUserId||`rentia:${crypto.randomUUID()}`;
  const organization=await client.organizations.createOrganization({name:input.storeName,createdBy:input.clerkUserId,privateMetadata:{storeUserId}});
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
