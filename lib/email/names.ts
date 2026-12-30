// Cómo se llama cada mail en el panel y en la administración. account: los del plan, los pagos y la cuenta.
export const EMAIL_NAMES:Record<string,{name:string;account?:boolean}>={
  welcome:{name:'Bienvenida',account:true},
  trial_ending:{name:'Tu prueba está por terminar',account:true},
  trial_ended:{name:'Terminó tu prueba',account:true},
  subscription_active:{name:'Plan activado',account:true},
  payment_failed:{name:'No pudimos cobrar tu plan',account:true},
  subscription_canceled:{name:'Baja confirmada',account:true},
  plan_expired:{name:'Pasaste al plan Gratis',account:true},
  price_increase:{name:'Tu plan sube por el dólar',account:true},
  withdrawal_resolved:{name:'Pedido de devolución resuelto',account:true},
  refund_done:{name:'Devolución hecha',account:true},
  billing_invoice:{name:'Tu factura de Rentia',account:true},
  customer_data_request:{name:'Un comprador pidió sus datos',account:true},
  connection_lost:{name:'Una conexión se cortó'},
  connection_expiring:{name:'Una conexión está por vencer'},
  weekly_summary:{name:'Resumen semanal'},
  alerts:{name:'Algo urgente para mirar'},
  meli_ship_today:{name:'Ventas de Mercado Libre para despachar hoy'},
  meli_ship_overdue:{name:'Ventas de Mercado Libre atrasadas'},
  store_ship_today:{name:'Ventas para despachar hoy'},
  store_ship_overdue:{name:'Ventas sin despachar'},
  cart_new:{name:'Carritos abandonados nuevos'},
  invoicing_problem:{name:'Una factura no salió'},
  invoicing_review:{name:'Facturas para revisar'},
  invoicing_month_end:{name:'Ventas sin facturar en el mes'},
  monotributo_recat:{name:'Toca recategorizarse'},
  import_payment_soon:{name:'Vence el pago de una importación'},
  import_payment_overdue:{name:'Pago de importación vencido'},
  import_late:{name:'Una importación no llegó'},
  meli_listing_losing:{name:'Publicaciones que pierden plata'},
  meli_fee_change:{name:'Cambió la comisión de Mercado Libre'},
  ad_losing:{name:'Un anuncio pierde plata'},
};
export const emailName=(kind:string)=>EMAIL_NAMES[kind]?.name??'Aviso de tu tienda';

export type SentEmail={kind:string;sentAt:string};
// Un mail que junta varios avisos (por ejemplo, tres ventas atrasadas) es uno solo en la lista.
export function sentEmails(rows:Array<{kind:string;ref:string;status:string;sent_at:string|null;created_at:string}>):SentEmail[] {
  const seen=new Set<string>(),list:SentEmail[]=[];
  for(const row of rows) {
    // Los que terminan en «@persona» son la copia de alguien del equipo.
    if(row.status!=='sent'||/@[^@]+$/.test(row.ref))continue;
    const sentAt=row.sent_at||row.created_at,key=`${row.kind}:${sentAt.slice(0,16)}`;
    if(!seen.has(key)){seen.add(key);list.push({kind:row.kind,sentAt});}
  }
  return list;
}
