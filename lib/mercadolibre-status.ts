// Browser-safe status only: no tokens, raw progress, seller resources or lease IDs.
export type MeliView={available:boolean;missingConfig?:string[];connection:{status:string;sellerId:string}|null;phase:'orders'|'products'|'done'|null;pending:boolean;retryAt:number;leaseExpiresAt?:number;batchUpdatedAt?:string|null;orders:number;products:number;pendingEvents:number;status:{last_completed_at:string|null;last_error:string|null;webhook_status:string}|null};

const reviewErrors=['mercadolibre_invalid_progress','mercadolibre_dense_window','mercadolibre_resource_owner','mercadolibre_order_owner','mercadolibre_shipment_owner'];
export function meliAutoSyncDue(view:MeliView|null,canManage:boolean,now=Date.now()) {
  return !!(canManage&&view?.available&&view.connection&&view.connection.status!=='reauthorization_required'&&!reviewErrors.includes(view.status?.last_error||'')&&view.retryAt<=now&&(view.leaseExpiresAt||0)<=now&&(view.pending||!view.status?.last_completed_at||now-Date.parse(view.status.last_completed_at)>20*60*1000));
}
