import {orderReturnNeedsReview} from './sales-channels';

// Estado de cobro de una venta y estado de una campaña de Mercado Libre, con las mismas palabras en la pantalla y
// en los archivos que se descargan. El archivo de ventas se arma en el servidor, sin el traductor: por eso los tres idiomas.
type Label={es:string;en:string;pt:string};
export const PAYMENT_LABELS:Record<string,Label>={
  paid:{es:'Pagada',en:'Paid',pt:'Paga'},
  pending:{es:'Pendiente',en:'Pending',pt:'Pendente'},
  authorized:{es:'Autorizada',en:'Authorized',pt:'Autorizada'},
  in_process:{es:'En proceso',en:'In process',pt:'Em processamento'},
  in_mediation:{es:'En mediación',en:'In mediation',pt:'Em mediação'},
  voided:{es:'Anulada',en:'Voided',pt:'Anulada'},
  cancelled:{es:'Cancelada',en:'Cancelled',pt:'Cancelada'},
  canceled:{es:'Cancelada',en:'Cancelled',pt:'Cancelada'},
  rejected:{es:'Rechazada',en:'Rejected',pt:'Recusada'},
  refunded:{es:'Reembolsada',en:'Refunded',pt:'Reembolsada'},
  partially_refunded:{es:'Reembolso parcial',en:'Partial refund',pt:'Reembolso parcial'},
  charged_back:{es:'Contracargo',en:'Chargeback',pt:'Estorno'},
  abandoned:{es:'Abandonada',en:'Abandoned',pt:'Abandonada'},
  expired:{es:'Vencida',en:'Expired',pt:'Vencida'},
};
export const RETURNED_LABEL:Label={es:'Devuelta',en:'Returned',pt:'Devolvida'};
export function paymentLabel(status:unknown,lang:keyof Label='es') {
  const value=String(status||''),label=Object.hasOwn(PAYMENT_LABELS,value.toLowerCase())?PAYMENT_LABELS[value.toLowerCase()]:null;
  return label?.[lang]||value||'—';
}
// Lo que se ve en la columna de cobro de Ventas: las devoluciones dicen "Devuelta".
export const orderPaymentLabel=(order:{payment_status:string},lang:keyof Label='es')=>orderReturnNeedsReview(order)?RETURNED_LABEL[lang]:paymentLabel(order.payment_status,lang);

export const adStatusLabel=(status:string)=>status==='active'?'Activa':status==='paused'?'Pausada':status;
