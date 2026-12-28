import { database } from './client';
import { argentinaDay } from '../lib/local-date';

// Estado de resultados: desde qué mes hay algo para mostrar y lo que ya retuvo Mercado Pago.

// Mes de la primera venta cobrada o del primer gasto en publicidad que cuenta Rentia, lo que haya sido antes. Los
// meses anteriores no se muestran: solo tendrían los costos fijos y darían una pérdida que no fue.
export async function firstStatementMonth(userId:string):Promise<string|null> {
  const row=await database().prepare(`SELECT
    (SELECT MIN(source_created_at) FROM orders WHERE user_id=? AND payment_status='paid' AND status<>'cancelled') AS sale,
    (SELECT MIN(revenue_date) FROM external_revenue WHERE user_id=? AND revenue>0) AS external_sale,
    (SELECT MIN(i.insight_date) FROM meta_insights_daily i JOIN meta_ad_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id WHERE i.user_id=? AND i.spend>0 AND (a.selected=1 OR a.included=1)) AS meta,
    (SELECT MIN(i.insight_date) FROM google_ads_insights_daily i JOIN google_ads_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id WHERE i.user_id=? AND i.spend>0 AND a.selected=1) AS google,
    (SELECT MIN(i.insight_date) FROM tiktok_insights_daily i JOIN tiktok_ad_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id WHERE i.user_id=? AND i.spend>0 AND a.selected=1) AS tiktok,
    (SELECT MIN(month) FROM manual_ad_spend WHERE user_id=?) AS manual`)
    .bind(userId,userId,userId,userId,userId,userId).first<Record<string,string|null>>();
  if(!row)return null;
  const months=[row.sale?argentinaDay(row.sale):null,row.external_sale,row.meta,row.google,row.tiktok,row.manual].flatMap(value=>value?[String(value).slice(0,7)]:[]);
  return months.sort()[0]||null;
}

// Impuestos que Mercado Pago ya descontó de los cobros del período (Ingresos Brutos), según cada venta.
export async function withheldTaxes(userId:string,since:string,until:string) {
  const row=await database().prepare("SELECT COALESCE(SUM(mp_withheld),0) AS total FROM orders WHERE user_id=? AND source_created_at>=? AND source_created_at<? AND payment_status='paid' AND status<>'cancelled'")
    .bind(userId,since,until).first<{total:number}>();
  return Math.round(Number(row?.total||0)*100)/100;
}
