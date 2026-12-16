import { after, NextResponse } from 'next/server';
import { getIntegrationUser } from '../../../../db/database';
import { invoiceInBackground } from '../../../../server/arca-invoicing';
import { handleTiendanubeWebhook, TiendanubeWebhookPayload, verifyTiendanubeWebhook } from '../../../../lib/tiendanube';

export async function POST(request:Request) {
  const rawBody=await request.text();
  const signature=request.headers.get('x-linkedstore-hmac-sha256');
  if (!await verifyTiendanubeWebhook(rawBody,signature)) return NextResponse.json({error:'invalid_signature'},{status:401});
  let payload:TiendanubeWebhookPayload;
  try { payload=JSON.parse(rawBody) as TiendanubeWebhookPayload; }
  catch { return NextResponse.json({error:'invalid_json'},{status:400}); }
  try {
    const deliveryId=request.headers.get('x-linkedstore-event-id')||request.headers.get('x-tiendanube-event-id')||request.headers.get('x-request-id');
    const result=await handleTiendanubeWebhook(rawBody,payload,deliveryId);
    // Facturación ARCA: una venta cobrada se factura sola (si la tienda lo activó).
    if (String(payload.event||'').startsWith('order/')) {
      const owner=await getIntegrationUser('tiendanube',String(payload.store_id)).catch(()=>null);
      if (owner?.user_id) after(()=>invoiceInBackground(owner.user_id));
    }
    return NextResponse.json({ok:true,...result});
  } catch (error) {
    return NextResponse.json({error:error instanceof Error?error.message:'webhook_failed'},{status:500});
  }
}
