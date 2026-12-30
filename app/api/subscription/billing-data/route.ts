import { z } from 'zod';
import { saveBillingProfile } from '../../../../db/plan-page';
import { parseBillingProfile } from '../../../../lib/plan-billing';
import { HttpError, route } from '../../../../server/http/route';

// Con qué datos hace Rentia la factura del plan.
const Body=z.object({name:z.unknown().optional(),cuit:z.unknown().optional(),condition:z.unknown().optional(),address:z.unknown().optional()});
export const PUT=route({access:'manager',body:Body},async({user,body})=>{
  const {profile,problem}=parseBillingProfile(body);
  if(problem)throw new HttpError(400,`invalid_${problem}`);
  await saveBillingProfile(user.id,profile);
  return {billing:{profile,saved:true}};
});
