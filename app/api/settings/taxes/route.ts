import { z } from 'zod';
import { confirmZeroTaxes, getTaxSettings, resetTaxConfirmation, saveGuidedTaxes, saveQuickTaxPercent, snoozeTaxNotice } from '../../../../db/tax-setup';
import { QUICK_TAX_MAX, TAX_PROVINCES } from '../../../../lib/tax-setup';
import { HttpError, route, validate } from '../../../../server/http/route';

// Impuestos de la tienda: lo que necesita la carga guiada (GET) y las acciones de los avisos (POST).
// En la carga guiada el % por venta lo calcula el servidor con las respuestas: nunca se toma un % armado
// por el navegador. La única excepción es «Guardar 3,5 % como mi impuesto» del aviso: ahí el % es la
// respuesta misma (más de 0 y hasta 30 %) y solo se guarda si todavía está en 0.
const flag=(fallback:boolean)=>z.boolean().catch(fallback);
const SetupBody=z.object({
  regime:z.enum(['mono','ri']),
  province:z.enum(TAX_PROVINCES.map(item=>item.key) as [string,...string[]]),
  iibbRate:z.coerce.number().min(0).max(20),
  convenio:flag(false),
  bank:flag(false),
  iibbIncluded:flag(true),
  cuota:z.coerce.number().min(0).max(100_000_000),
  iibbMonthly:z.coerce.number().min(0).max(100_000_000),
  since:z.enum(['todo','hoy']),
});
const PercentBody=z.object({percent:z.coerce.number().gt(0).max(QUICK_TAX_MAX)});

export const GET=route({},async({user})=>({taxes:await getTaxSettings(user.id)}));

export const POST=route({access:'manager',body:z.object({action:z.enum(['confirm_zero','reset','snooze','setup','percent'])}).loose(),invalidBody:'invalid_action'},async({user,body})=>{
  if(body.action==='confirm_zero'){
    if(!await confirmZeroTaxes(user.id))throw new HttpError(409,'taxes_not_zero');
    return {ok:true};
  }
  if(body.action==='reset'){
    if(!await resetTaxConfirmation(user.id))throw new HttpError(409,'settings_required');
    return {ok:true};
  }
  if(body.action==='snooze'){
    const until=await snoozeTaxNotice(user.id);
    if(!until)throw new HttpError(409,'settings_required');
    return {ok:true,until};
  }
  if(body.action==='percent'){
    const saved=await saveQuickTaxPercent(user.id,validate(PercentBody,body,'invalid_taxes').percent);
    if(typeof saved==='string')throw new HttpError(409,saved);
    return {ok:true,...saved};
  }
  const saved=await saveGuidedTaxes(user.id,validate(SetupBody,body,'invalid_taxes'));
  if(!saved)throw new HttpError(409,'settings_required');
  return {ok:true,...saved};
});
