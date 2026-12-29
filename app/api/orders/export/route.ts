import { route } from '../../../../server/http/route';
import {ordersContext} from '../../../../server/orders-list';
import {iterateAnalyticsOrders} from '../../../../db/database';
import {adShare,inView} from '../../../../lib/order-list';
import {orderCounting} from '../../../../lib/sales-channels';
import type {ExportOrder} from '../../../../lib/order-book';

// Las órdenes del filtro, una por renglón, para armar el Excel en el navegador. Van de a poco: así entra cualquier
// cantidad sin ocupar memoria.
export const GET=route({},async({user,request})=>{
  const {days,range,query,filter,ads,price}=await ordersContext(user.id,new URL(request.url));
  const iterator=iterateAnalyticsOrders(user.id,days,0,range,query,'export')[Symbol.asyncIterator](),encoder=new TextEncoder();
  const stream=new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        let output='';
        for(let count=0;count<200;count++) {
          const next=await iterator.next();
          if(next.done){if(output)controller.enqueue(encoder.encode(output));controller.close();return;}
          const raw=next.value;
          if(filter.channel&&raw.provider!==filter.channel)continue;
          const order=price(raw);
          if(!inView(order,filter.view,ads))continue;
          const counting=orderCounting(order),counted=counting==='counted',pieces=order.refund_adjustment;
          const line:ExportOrder={number:String(raw.order_number||order.external_order_id),at:order.source_created_at,provider:order.provider,status:order.payment_status,counting,
            items:String(raw.item_names||''),units:Number(raw.units||0),method:raw.payment_method?String(raw.payment_method):null,type:raw.payment_type?String(raw.payment_type):null,installments:Number(raw.payment_installments||0)||null,
            arrival:order.arrival?.label||null,campaign:order.arrival?.campaign||null,ad:order.arrival?.ad||null,currency:String(raw.currency||'ARS'),total:order.total,
            // Una devolución cerrada solo resta lo que se perdió; sin cerrar, todavía no se sabe.
            costs:counted?[order.product_cost,order.shipping_cost,order.commission_cost,order.tax_cost,order.additional_cost]:counting==='refund'&&order.refund_loss!==null&&pieces?[order.refund_loss-pieces.shipping-pieces.fees-pieces.taxes-pieces.extra,pieces.shipping,pieces.fees,pieces.taxes,pieces.extra]:null,
            profit:counted?order.profit:counting==='refund'&&order.refund_loss!==null?-order.refund_loss:null,ads:counted?adShare(ads,order)||0:null};
          output+=JSON.stringify(line)+'\n';
        }
        controller.enqueue(encoder.encode(output||'\n'));
      }catch(error){controller.error(error);}
    },
    async cancel(){await iterator.return(undefined);},
  });
  return new Response(stream,{headers:{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'private, no-store'}});
});
