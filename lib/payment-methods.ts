// Medios de pago como los ve la persona: "pago-nube" → "Pago Nube".
const PAYMENT_METHODS:Record<string,string>={'not-provided':'No informado',not_provided:'No informado','not provided':'No informado','pago-nube':'Pago Nube',pago_nube:'Pago Nube','mercado-pago':'Mercado Pago',mercado_pago:'Mercado Pago',mercadopago:'Mercado Pago',mercadolibre:'Mercado Libre','mercado-libre':'Mercado Libre',transferencia:'Transferencia',wire_transfer:'Transferencia','wire-transfer':'Transferencia','bank-transfer':'Transferencia',bank_transfer:'Transferencia',cash:'Efectivo',efectivo:'Efectivo',credit_card:'Tarjeta de crédito',debit_card:'Tarjeta de débito',account_money:'Dinero en cuenta',ticket:'Efectivo (cupón)',whatsapp:'WhatsApp'};
export function paymentMethodLabel(value:string|null|undefined) {
  const text=String(value||'').trim();
  if (!text) return '';
  return PAYMENT_METHODS[text.toLowerCase()]||(/^[a-z0-9_-]+$/.test(text)?text.replace(/[-_]+/g,' ').replace(/^./,letter=>letter.toUpperCase()):text);
}
