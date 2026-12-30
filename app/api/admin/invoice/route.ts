import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAdminAction } from '../../../../db/admin';
import { deleteInvoiceFile, getInvoiceFile, resolvePlanRequest, saveInvoiceFile } from '../../../../db/plan-page';
import { billingInvoiceEmail } from '../../../../lib/email/templates';
import { notify, storeName } from '../../../../lib/notifications';
import { INVOICE_NAMES } from '../../../../lib/plan-billing';
import { rentiaOwner } from '../../../../server/rentia-owner';

// Facturas de los planes: las sube un dueño de Rentia y la tienda las baja desde Plan y facturación. Solo los dueños.
const MAX_BYTES=3_000_000;
const Kind=z.enum(['factura','nota_credito']);
const Target=z.object({userId:z.string().min(1).max(200),paymentId:z.string().min(1).max(200),kind:Kind});
const Body=z.discriminatedUnion('action',[
  Target.extend({action:z.literal('upload'),fileName:z.string().max(200),content:z.string().min(8).max(Math.ceil(MAX_BYTES/3)*4+4)}),
  Target.extend({action:z.literal('remove')}),
  z.object({action:z.literal('contacted'),userId:z.string().min(1).max(200)}),
]);

export async function GET(request:Request) {
  if(!await rentiaOwner())return NextResponse.json({error:'forbidden'},{status:403});
  const query=new URL(request.url).searchParams,file=await getInvoiceFile(query.get('tienda')||'',query.get('pago')||'',query.get('tipo')||'');
  if(!file)return NextResponse.json({error:'invoice_not_found'},{status:404});
  return new Response(new Uint8Array(Buffer.from(file.content,'base64')),{headers:{'content-type':'application/pdf','content-disposition':`inline; filename="${file.file_name}"`,'x-content-type-options':'nosniff','cache-control':'private, no-store'}});
}

export async function POST(request:Request) {
  const actor=await rentiaOwner();
  if(!actor)return NextResponse.json({error:'forbidden'},{status:403});
  if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'invalid_origin'},{status:403});
  const parsed=Body.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return NextResponse.json({error:'invalid_body'},{status:400});
  const input=parsed.data;
  if(input.action==='contacted') {
    if(await resolvePlanRequest(input.userId))await logAdminAction(actor,'enterprise',input.userId,'Marcó como contactado su pedido de Enterprise');
    return NextResponse.json({ok:true});
  }
  const name=INVOICE_NAMES[input.kind];
  if(input.action==='remove') {
    if(await deleteInvoiceFile(input.userId,input.paymentId,input.kind))await logAdminAction(actor,'invoice',input.userId,`Borró un archivo del plan: ${name}`);
    return NextResponse.json({ok:true});
  }
  const bytes=Buffer.from(input.content,'base64');
  if(bytes.length>MAX_BYTES)return NextResponse.json({error:'too_big'},{status:413});
  // Tiene que ser un PDF de verdad, no cualquier archivo con ese nombre.
  if(bytes.subarray(0,5).toString('latin1')!=='%PDF-')return NextResponse.json({error:'not_pdf'},{status:400});
  const base=input.fileName.replace(/\.pdf$/i,'').normalize('NFD').replace(/[^\w.-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80);
  const saved=await saveInvoiceFile({userId:input.userId,paymentId:input.paymentId,kind:input.kind,fileName:`${base||'factura-rentia'}.pdf`,content:bytes.toString('base64'),actor});
  if(!saved)return NextResponse.json({error:'payment_not_found'},{status:404});
  await logAdminAction(actor,'invoice',input.userId,`Subió un archivo del plan: ${name}`);
  // Una sola vez por cobro: si la reemplaza porque estaba mal, no se le manda otro mail.
  const mail=await notify(input.userId,'billing_invoice',`${input.paymentId}:${input.kind}`,account=>billingInvoiceEmail({ownerName:account.owner_name,storeName:storeName(account),credit:input.kind==='nota_credito'}));
  return NextResponse.json({ok:true,emailed:mail.sent,repeated:!mail.sent&&mail.reason==='already_sent'});
}
