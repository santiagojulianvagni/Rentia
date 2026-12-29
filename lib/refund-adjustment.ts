// A local accounting confirmation, never a request to refund money upstream.
// full_keep_product: se devolvió todo y el cliente se quedó con el producto (se pierde su costo).
// full_not_shipped: se devolvió todo y el producto no se perdió, porque no se despachó o volvió en condiciones de
// venderse (solo cuentan los cargos retenidos).
export type RefundKind='full_keep_product'|'full_not_shipped';
export type RefundAdjustment={version:1;kind:RefundKind;shipping:number;fees:number;taxes:number;extra:number;confirmedAt:string;confirmedBy?:string};
export function readRefundAdjustment(value:unknown):RefundAdjustment|null {
  try {
    const row=typeof value==='string'?JSON.parse(value):value;
    if(!row||row.version!==1||!['full_keep_product','full_not_shipped'].includes(row.kind)||typeof row.confirmedAt!=='string'||!Number.isFinite(Date.parse(row.confirmedAt)))return null;
    if(['shipping','fees','taxes','extra'].some(key=>typeof row[key]!=='number'||!Number.isFinite(row[key])||row[key]<0||row[key]>1e9))return null;
    return row;
  }catch{return null;}
}
export function refundLoss(order:{payment_status:unknown;product_cost:unknown;positive_product_cost?:unknown;item_count?:unknown;missing_product_costs?:unknown},adjustment:RefundAdjustment|null):number|null {
  // Partial refunds need a separate remaining-revenue calculation. Never treat
  // one as a full refund or subtract the sale price after excluding its revenue.
  if(!adjustment||!['refunded','charged_back'].includes(String(order.payment_status)))return null;
  // Sin envío el producto no se perdió: solo cuentan los cargos que no se reintegraron.
  if(adjustment.kind==='full_not_shipped')return adjustment.shipping+adjustment.fees+adjustment.taxes+adjustment.extra;
  if(!(Number(order.item_count)>0)||Number(order.missing_product_costs)!==0)return null;
  // El producto no volvió: la pérdida es al menos su costo. Un costo cargado en cero en una variante
  // no puede dejarla en $ 0 si el mismo producto tiene costo en otro lado (positive_product_cost).
  // Sin ningún costo positivo, la pérdida queda por conciliar en vez de mostrarse como $ 0.
  const product=Math.max(Number(order.product_cost||0),Number(order.positive_product_cost||0));
  if(!(product>0))return null;
  return product+adjustment.shipping+adjustment.fees+adjustment.taxes+adjustment.extra;
}
