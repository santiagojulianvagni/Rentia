import { after, NextResponse } from 'next/server';
import { getIntegrationUser } from '../../../../db/database';
import { invoiceInBackground } from '../../../../server/arca-invoicing';
import { handleShopifyWebhook, shopifyRuntime } from '../../../../lib/shopify';
import { normalizeShopDomain, SHOPIFY_PRIVACY_TOPICS, verifyShopifyWebhook } from '../../../../lib/shopify-core';
import { handleTiendanubePrivacy } from '../../../../lib/tiendanube-privacy';

// Avisos de Shopify: ventas y productos nuevos o cambiados, desinstalación y los tres pedidos de
// privacidad obligatorios (todos firmados con el secreto de la app).
export async function POST(request:Request) {
  const rawBody=await request.text();
  if (!verifyShopifyWebhook(rawBody,request.headers.get('x-shopify-hmac-sha256'),shopifyRuntime().SHOPIFY_CLIENT_SECRET)) return NextResponse.json({error:'invalid_signature'},{status:401});
  const topic=(request.headers.get('x-shopify-topic')||'').toLowerCase();
  const shop=normalizeShopDomain(request.headers.get('x-shopify-shop-domain'));
  if (!topic||!shop) return NextResponse.json({error:'invalid_webhook'},{status:400});
  let payload:unknown;
  try { payload=JSON.parse(rawBody); }
  catch { return NextResponse.json({error:'invalid_json'},{status:400}); }
  try {
    if (Object.hasOwn(SHOPIFY_PRIVACY_TOPICS,topic)) {
      const privacyTopic=SHOPIFY_PRIVACY_TOPICS[topic as keyof typeof SHOPIFY_PRIVACY_TOPICS];
      return NextResponse.json({ok:true,...await handleTiendanubePrivacy(privacyTopic,{...(payload as Record<string,unknown>),shop_domain:shop},undefined,'shopify')});
    }
    const deliveryId=request.headers.get('x-shopify-webhook-id')||request.headers.get('x-shopify-event-id');
    const result=await handleShopifyWebhook(rawBody,shop,topic,deliveryId);
    // Facturación ARCA: una venta cobrada se factura sola (si la tienda lo activó).
    if (topic.startsWith('orders/')||topic.startsWith('refunds/')) {
      const owner=await getIntegrationUser('shopify',shop).catch(()=>null);
      if (owner?.user_id) after(()=>invoiceInBackground(owner.user_id));
    }
    return NextResponse.json({ok:true,...result});
  } catch {
    // Shopify reintenta si no recibe 2XX.
    return NextResponse.json({error:'webhook_failed'},{status:500});
  }
}
