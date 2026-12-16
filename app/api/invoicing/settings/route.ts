import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { after } from 'next/server';
import { runInvoicing, saveArcaSettings } from '../../../../server/arca-invoicing';
import { IVA_RATES, type IvaRate } from '../../../../lib/arca/rules';

const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Body=z.object({
  cuit:z.string().trim().max(20),
  pointOfSale:z.number().int().min(0).max(99998),
  channels:z.array(z.enum(['tiendanube','shopify','mercadolibre'])).max(3),
  startDate:day,
  defaultIvaRate:z.number().refine(value=>(IVA_RATES as readonly number[]).includes(value)),
  mode:z.enum(['manual','auto']),
  grossIncomeId:z.string().trim().max(40).nullable(),
  activityStart:day.nullable(),
  activate:z.boolean().optional(),
});

// Los datos fiscales los cambia solo el dueño o un administrador.
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_settings'},async({user,body})=>{
  const result=await saveArcaSettings(user.id,{...body,defaultIvaRate:body.defaultIvaRate as IvaRate,pointOfSale:body.pointOfSale||1});
  if(!result.ok) throw new HttpError(400,result.code,{problems:result.problems});
  if(body.activate&&result.settings.activatedAt) after(()=>runInvoicing(user.id).then(()=>undefined,()=>undefined));
  return {ok:true,settings:result.settings,autoBlocked:result.autoBlocked};
});
