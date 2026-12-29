import { z } from 'zod';
import { countImports, createImport, deleteImport, listImports, updateImport } from '../../../db/database';
import { isMonotributista } from '../../../db/monotributo';
import { variantsBelongToUser } from '../../../db/inventory-cash';
import { HttpError, route } from '../../../server/http/route';
import { importRates, needsRates, withRates } from '../../../server/import-rates';
import { CURRENCIES, MAX_IMPORTS, MAX_LINES, MAX_PAYMENTS, PAYMENT_CONCEPTS, type ImportInput } from '../../../lib/imports';
import { argentinaDay } from '../../../lib/local-date';

const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const amount=z.number().min(0).max(1e12);
const Payment=z.object({
  concept:z.enum(PAYMENT_CONCEPTS),
  label:z.string().trim().max(40).optional(),
  amount,
  currency:z.enum(CURRENCIES),
  date:day.nullable(),
  paid:z.boolean(),
  paidOn:day.nullish(),
  rate:z.number().positive().max(1e7).nullish(),
});
const Line=z.object({
  variantId:z.number().int().positive().nullable(),
  name:z.string().trim().max(120),
  units:z.number().int().min(1).max(10_000_000),
  price:amount.nullable(),
  lost:z.number().int().min(0).max(10_000_000),
  sellPrice:amount.nullish(),
  perMonth:z.number().min(0).max(1e7).nullish(),
}).refine(line=>line.lost<=line.units);
const ImportBody=z.object({
  name:z.string().trim().min(1).max(80),
  lines:z.array(Line).min(1).max(MAX_LINES),
  split:z.enum(['value','units']),
  planned:z.boolean(),
  arrivalDate:day.nullable(),
  received:z.boolean(),
  receivedOn:day.nullable(),
  recoversIva:z.boolean().nullable(),
  payments:z.array(Payment).max(MAX_PAYMENTS),
});
const UpdateBody=ImportBody.extend({id:z.number().int().positive()});
const DeleteBody=z.object({id:z.number().int().positive()});

const today=()=>argentinaDay(new Date().toISOString());
async function clean(userId:string,input:ImportInput):Promise<ImportInput> {
  const ids=input.lines.flatMap(line=>line.variantId===null?[]:[line.variantId]);
  if(new Set(ids).size!==ids.length) throw new HttpError(400,'repeated_product');
  if(ids.length&&!await variantsBelongToUser(userId,ids)) throw new HttpError(400,'unknown_product');
  const payments=needsRates(input.payments)?withRates(input.payments,await importRates(userId),today()):withRates(input.payments,{today:null,on:()=>null},today());
  return {...input,planned:input.planned&&!input.received,receivedOn:input.received?input.receivedOn||(input.arrivalDate&&input.arrivalDate<=today()?input.arrivalDate:today()):null,payments};
}

// regime: si la tienda ya dijo que es monotributista no recupera el IVA; si es responsable inscripta, sí.
export const GET=route({},async({user})=>{
  const [imports,mono]=await Promise.all([listImports(user.id),isMonotributista(user.id).catch(()=>null)]);
  if(!imports.some(item=>needsRates(item.payments))) return {imports,mono};
  const rates=await importRates(user.id),now=today();
  return {imports:imports.map(item=>needsRates(item.payments)?{...item,payments:withRates(item.payments,rates,now)}:item),mono};
});

// Las importaciones son de toda la tienda: las administran propietarios y administradores.
export const POST=route({access:'manager',origin:'same',body:ImportBody,invalidBody:'invalid_import'},async({user,body})=>{
  if(await countImports(user.id)>=MAX_IMPORTS) throw new HttpError(409,'too_many_imports');
  const item=await createImport(user.id,await clean(user.id,body));
  if(!item) throw new HttpError(500,'import_not_saved');
  return {import:item};
});

export const PATCH=route({access:'manager',origin:'same',body:UpdateBody,invalidBody:'invalid_import'},async({user,body})=>{
  const {id,...input}=body;
  const item=await updateImport(user.id,id,await clean(user.id,input));
  if(!item) throw new HttpError(404,'import_not_found');
  return {import:item};
});

export const DELETE=route({access:'manager',origin:'same',body:DeleteBody,invalidBody:'invalid_import'},async({user,body})=>{
  if(!await deleteImport(user.id,body.id)) throw new HttpError(404,'import_not_found');
  return {ok:true};
});
