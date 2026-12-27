import { route } from '../../../../server/http/route';
import {planAnalyticsRange} from '../../../../server/analytics-window';
import {analyticsWindow,getSettings,getCostRules,getPaidOrderTotals,iterateAnalyticsOrders} from '../../../../db/database';
import {allocateOrderCosts,costSettings,orderCosts} from '../../../../lib/order-calculations';
import {calculateVariableAdditionalCosts,type CostRule} from '../../../../lib/cost-engine';
import {orderCounting} from '../../../../lib/sales-channels';
import {orderPaymentLabel} from '../../../../lib/order-status';

function csvCell(value:unknown) {
  let text=String(value??'');
  if(typeof value==='string'&&/^[=+\-@\t\r]/.test(text))text=`'${text}`;
  return `"${text.replaceAll('"','""')}"`;
}

// Títulos y nombre del archivo en el idioma del panel.
const FILES={
  es:{headers:'Orden,Origen,Fecha,Estado,Venta,Costos,Ganancia,Margen',name:'rentia-ordenes.csv'},
  en:{headers:'Order,Source,Date,Status,Sale,Costs,Profit,Margin',name:'rentia-orders.csv'},
  pt:{headers:'Pedido,Origem,Data,Status,Venda,Custos,Lucro,Margem',name:'rentia-pedidos.csv'},
};

export const GET=route({},async({user,request})=>{
  const url=new URL(request.url),{days,range}=await planAnalyticsRange(user.id,url),query=(url.searchParams.get('q')||'').trim().slice(0,256);
  const [settings,rulesData,totals]=await Promise.all([getSettings(user.id),getCostRules(user.id),getPaidOrderTotals(user.id,days,range)]);
  const config=costSettings(settings as Record<string,unknown>|null),rules=rulesData.results as unknown as CostRule[];
  const additional=calculateVariableAdditionalCosts(totals.revenue,days,rules,new Date(analyticsWindow(days,0,range).periodEnd));
  const iterator=iterateAnalyticsOrders(user.id,days,0,range,query)[Symbol.asyncIterator](),encoder=new TextEncoder();
  const lang=url.searchParams.get('lang'),language=lang==='en'||lang==='pt'?lang:'es',file=FILES[language];
  let header=true;
  const stream=new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        let output=header?'\uFEFF'+file.headers+'\r\n':'';header=false;
        for(let count=0;count<100;count++) {
          const next=await iterator.next();
          if(next.done){if(output)controller.enqueue(encoder.encode(output));controller.close();return;}
          const order=allocateOrderCosts(orderCosts(next.value,config,rules),totals.revenue,totals.orders,additional);
          // Pendientes de pago y anuladas no suman costos ni ganancia (igual que en el panel); los reembolsos, su pérdida si ya se registró.
          const counting=orderCounting({payment_status:String(order.payment_status||''),status:order.status===undefined||order.status===null?null:String(order.status)}),counted=counting==='counted',refundKnown=counting==='refund'&&order.refund_loss!==null;
          output+=[order.order_number||order.external_order_id,order.provider,order.source_created_at,orderPaymentLabel({payment_status:String(order.payment_status||'')},language),order.total,counted?order.product_cost+order.shipping_cost+order.commission_cost+order.tax_cost+order.additional_cost:refundKnown?order.refund_loss:'',counted||refundKnown?order.profit:'',counted?order.margin.toFixed(2):''].map(csvCell).join(',')+'\r\n';
        }
        controller.enqueue(encoder.encode(output));
      }catch(error){controller.error(error);}
    },
    async cancel(){await iterator.return(undefined);},
  });
  return new Response(stream,{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="'+file.name+'"','cache-control':'private, no-store'}});
});
