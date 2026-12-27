// Por qué Mercado Pago no abrió el pago, en palabras simples. El motivo sale del texto de error de su API.
export type CheckoutReason='same_account'|'test_account'|'payer_email'|'unknown';

export function checkoutReason(detail:string):CheckoutReason {
  if(/payer and collector cannot be the same/i.test(detail))return 'same_account';
  if(/both payer and collector must be real or test|invalid_users/i.test(detail))return 'test_account';
  // "User bad request": lo que contestó con un email con "+" que no es de ninguna cuenta (26/12/2026).
  if(/user bad request|payer_email|payer email|invalid (e-?mail|payer)|email.*(invalid|not valid)/i.test(detail))return 'payer_email';
  return 'unknown';
}

export function checkoutProblem(reason:string|undefined,payer:string) {
  if(reason==='same_account')return 'Ese email es de la cuenta de Mercado Pago que cobra Rentia: no se puede pagar a sí misma. Usá el email de otra cuenta de Mercado Pago.';
  if(reason==='test_account')return 'Ese email es de una cuenta de prueba de Mercado Pago. Usá el email de una cuenta real.';
  if(reason==='payer_email')return 'Mercado Pago no aceptó ese email. Escribí el mismo email con el que entrás a tu cuenta de Mercado Pago.';
  return `${payer} no nos dejó abrir el pago. No se te cobró nada. Probá de nuevo en unos minutos o escribinos a hola@rentiaapp.com.`;
}
