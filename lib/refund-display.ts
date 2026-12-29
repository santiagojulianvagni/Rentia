import type { RefundAdjustment } from './refund-adjustment';

// Cómo se muestra una devolución. Regla de colores: verde solo para plata ganada; una devolución nunca va
// en verde: gris si no perdiste nada, rojo si perdiste y amarillo si falta decir qué pasó con el producto.
export type RefundView={kind:'none'|'loss'|'review';label:string;quality:string;tone:'p-n'|'p-r'|'p-a';loss:number|null};
export function refundView(order:{refund_adjustment?:RefundAdjustment|null;refund_loss?:number|null}):RefundView {
  const loss=order.refund_loss??null,adjustment=order.refund_adjustment??null;
  if(loss===null||!adjustment)return {kind:'review',label:'Devolución por revisar',quality:adjustment?'Reembolso total · falta el costo del producto':'Reembolso · falta decir qué pasó con el producto',tone:'p-a',loss:null};
  const what=adjustment.kind==='full_not_shipped'?'el producto no se perdió':'el producto no volvió';
  if(loss<=0)return {kind:'none',label:'Devolución cerrada · sin pérdida',quality:`Reembolso total · ${what} · sin pérdida`,tone:'p-n',loss:0};
  return {kind:'loss',label:'Devolución con pérdida',quality:`Reembolso total · ${what}`,tone:'p-r',loss};
}
