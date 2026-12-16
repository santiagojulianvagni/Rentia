import { z } from 'zod';
import { countImports, createImport, deleteImport, listImports, updateImport, variantBelongsToUser } from '../../../db/database';
import { HttpError, route } from '../../../server/http/route';
import { CURRENCIES, MAX_IMPORTS, MAX_PAYMENTS, PAYMENT_CONCEPTS } from '../../../lib/imports';

const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Payment=z.object({
  concept:z.enum(PAYMENT_CONCEPTS),
  label:z.string().trim().max(40).optional(),
  amount:z.number().min(0).max(1e12),
  currency:z.enum(CURRENCIES),
  date:day.nullable(),
  paid:z.boolean(),
});
const ImportBody=z.object({
  name:z.string().trim().min(1).max(80),
  variantId:z.number().int().positive().nullable(),
  units:z.number().int().min(1).max(10_000_000),
  arrivalDate:day.nullable(),
  received:z.boolean(),
  payments:z.array(Payment).max(MAX_PAYMENTS),
});
const UpdateBody=ImportBody.extend({id:z.number().int().positive()});
const DeleteBody=z.object({id:z.number().int().positive()});

async function checkVariant(userId:string,variantId:number|null) {
  if(variantId!==null&&!await variantBelongsToUser(userId,variantId)) throw new HttpError(400,'unknown_product');
}

export const GET=route({},async({user})=>({imports:await listImports(user.id)}));

// Las importaciones son de toda la tienda: las administran propietarios y administradores.
export const POST=route({access:'manager',origin:'same',body:ImportBody,invalidBody:'invalid_import'},async({user,body})=>{
  if(await countImports(user.id)>=MAX_IMPORTS) throw new HttpError(409,'too_many_imports');
  await checkVariant(user.id,body.variantId);
  const item=await createImport(user.id,body);
  if(!item) throw new HttpError(500,'import_not_saved');
  return {import:item};
});

export const PATCH=route({access:'manager',origin:'same',body:UpdateBody,invalidBody:'invalid_import'},async({user,body})=>{
  const {id,...input}=body;
  await checkVariant(user.id,input.variantId);
  const item=await updateImport(user.id,id,input);
  if(!item) throw new HttpError(404,'import_not_found');
  return {import:item};
});

export const DELETE=route({access:'manager',origin:'same',body:DeleteBody,invalidBody:'invalid_import'},async({user,body})=>{
  if(!await deleteImport(user.id,body.id)) throw new HttpError(404,'import_not_found');
  return {ok:true};
});
