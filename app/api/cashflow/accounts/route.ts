import { z } from 'zod';
import { createCashAccount, deleteCashAccount, listCashAccounts, updateCashAccount } from '../../../../db/database';
import { HttpError, route } from '../../../../server/http/route';
import { ACCOUNT_KINDS, CURRENCIES, MAX_ACCOUNTS } from '../../../../lib/imports';

const AccountBody=z.object({name:z.string().trim().min(1).max(40),kind:z.enum(ACCOUNT_KINDS),currency:z.enum(CURRENCIES),balance:z.number().min(-1e12).max(1e12)});
const UpdateBody=AccountBody.extend({id:z.number().int().positive()});
const DeleteBody=z.object({id:z.number().int().positive()});
const duplicate=(error:unknown)=>String((error as {code?:string})?.code)==='23505'||/unique|duplicate/i.test(String((error as Error)?.message));

export const GET=route({},async({user})=>({accounts:await listCashAccounts(user.id)}));

export const POST=route({access:'manager',origin:'same',body:AccountBody,invalidBody:'invalid_account'},async({user,body})=>{
  if((await listCashAccounts(user.id)).length>=MAX_ACCOUNTS) throw new HttpError(409,'too_many_accounts');
  const account=await createCashAccount(user.id,body);
  if(!account) throw new HttpError(409,'account_name_taken');
  return {account};
});

export const PATCH=route({access:'manager',origin:'same',body:UpdateBody,invalidBody:'invalid_account'},async({user,body})=>{
  const {id,...input}=body;
  try {
    const account=await updateCashAccount(user.id,id,input);
    if(!account) throw new HttpError(404,'account_not_found');
    return {account};
  } catch(error) {
    if(error instanceof HttpError) throw error;
    if(duplicate(error)) throw new HttpError(409,'account_name_taken');
    throw error;
  }
});

export const DELETE=route({access:'manager',origin:'same',body:DeleteBody,invalidBody:'invalid_account'},async({user,body})=>{
  if(!await deleteCashAccount(user.id,body.id)) throw new HttpError(404,'account_not_found');
  return {ok:true};
});
