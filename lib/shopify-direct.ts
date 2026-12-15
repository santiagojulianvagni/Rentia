import { clerkClient } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { getAccountByEmail, getStoreIdentityByAccount, saveChannels } from '../db/database';
import { notify, storeName as accountStoreName } from './notifications';
import { welcomeEmail } from './email/templates';
import { TRIAL_DAYS } from './plans';
import { shopifyGraphql } from './shopify';
import { createStoreAccount } from './store-account';
import { SHOPIFY_SIGNIN_SECONDS, shopifySignInCookie } from './shopify-oauth';

// Ingreso directo desde Shopify: quien instala Rentia desde la tienda de apps entra al panel sin
// registrarse. El permiso de Shopify (OAuth) prueba que la persona administra esa tienda; con eso
// Rentia crea la cuenta con el mail del dueño de la tienda o, si la tienda ya estaba conectada,
// abre la cuenta que la tiene. La sesión se abre con un pase de un solo uso que vence en minutos.
// PENDIENTE (después de la aprobación de Shopify): crear el mail como "reserved" (sin verificar),
// hallazgo F26 de la auditoría del 15/12. Se dejó verificado durante la revisión para no cambiar el
// ingreso de los revisores sin poder probarlo.
// El mail de la tienda lo escribe quien administra la tienda en Shopify, y Shopify no prueba que sea
// suyo: la cuenta se crea con ese mail sin verificar ("reserved" en Clerk). Nadie más puede usarlo
// para registrarse, pero no cuenta como verificado (por ejemplo, para /admin o invitaciones) hasta que
// la persona lo confirma con el código que le manda Clerk.

export const SHOP_OWNER_QUERY=`query RentiaShopOwner{shop{name email shopOwnerName}}`;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const text=(value:unknown)=>typeof value==='string'?value.trim():'';

export async function shopifyOwner(shop:string,token:string) {
  const data=await shopifyGraphql(shop,token,SHOP_OWNER_QUERY);
  const info=(data as {shop?:Record<string,unknown>}).shop||{};
  const email=text(info.email).toLowerCase();
  if (!EMAIL.test(email)||email.length>254) return null;
  const storeName=text(info.name).slice(0,120)||shop.replace(/\.myshopify\.com$/,'');
  const ownerName=text(info.shopOwnerName).slice(0,120)||email.split('@')[0];
  return {email,storeName,ownerName};
}

export type DirectAccount={storeUserId:string;clerkUserId:string};
export type DirectResult={created:true;account:DirectAccount}|{created:false;reason:'no_email'|'email_in_use'};

// Crea la cuenta de Rentia para una tienda nueva. Si el mail ya tiene cuenta (en Rentia o en el
// inicio de sesión), no se entra solo: esa persona tiene que ingresar con su contraseña, para que
// nadie pueda abrir una cuenta ajena poniendo ese mail en su tienda.
export async function createDirectAccount(shop:string,token:string):Promise<DirectResult> {
  const owner=await shopifyOwner(shop,token);
  if (!owner) return {created:false,reason:'no_email'};
  if (await getAccountByEmail(owner.email)) return {created:false,reason:'email_in_use'};
  const client=await clerkClient();
  const existing=await client.users.getUserList({emailAddress:[owner.email],limit:1});
  if (existing.totalCount>0||existing.data.length) return {created:false,reason:'email_in_use'};
  const [firstName,...rest]=owner.ownerName.split(/\s+/);
  const user=await client.users.createUser({emailAddress:[owner.email],firstName:firstName||undefined,lastName:rest.join(' ')||undefined,skipPasswordRequirement:true,legalAcceptedAt:new Date()});
  try {
    const {storeUserId}=await createStoreAccount({clerkUserId:user.id,email:owner.email,storeName:owner.storeName,ownerName:owner.ownerName});
    await saveChannels(storeUserId,['shopify']);
    await notify(storeUserId,'welcome','account',account=>welcomeEmail({ownerName:account.owner_name,storeName:accountStoreName(account),trialDays:TRIAL_DAYS})).catch(()=>undefined);
    return {created:true,account:{storeUserId,clerkUserId:user.id}};
  } catch (error) {
    await client.users.deleteUser(user.id).catch(()=>undefined);
    throw error;
  }
}

// Dueño (en el inicio de sesión) de la cuenta de Rentia que tiene la tienda.
export async function ownerClerkUser(storeUserId:string) {
  return (await getStoreIdentityByAccount(storeUserId))?.owner_clerk_user_id||null;
}

export async function signInTicket(clerkUserId:string) {
  const client=await clerkClient();
  return (await client.signInTokens.createSignInToken({userId:clerkUserId,expiresInSeconds:SHOPIFY_SIGNIN_SECONDS})).token;
}

// El pase no va en la dirección: viaja cifrado en una cookie HttpOnly que queda solo en este navegador
// (el que hizo el pedido de permiso). Sin la clave del servidor no hay ingreso directo (devuelve null).
export async function ticketRedirect(requestUrl:string,pass:{ticket:string;next:string;clerkUserId:string;account:string;shop:string},key:string|undefined) {
  if (!key) return null;
  const response=NextResponse.redirect(new URL('/ingresar/shopify',requestUrl));
  response.headers.set('cache-control','no-store');
  response.headers.append('set-cookie',await shopifySignInCookie(pass,key));
  return response;
}
