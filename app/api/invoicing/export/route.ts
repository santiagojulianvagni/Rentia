import { route } from '../../../../server/http/route';
import { invoiceExport } from '../../../../server/arca-view';
import { invoiceFilters } from '../filters';

// Los comprobantes emitidos del filtro, uno por renglón, para armar el Excel en el navegador. Van de a poco: así entra
// cualquier cantidad sin ocupar memoria.
export const GET=route({},async({user,url})=>{
  const iterator=invoiceExport(user.id,invoiceFilters(url)),encoder=new TextEncoder();
  const stream=new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        let output='';
        for(let count=0;count<200;count++) {
          const next=await iterator.next();
          if(next.done){if(output)controller.enqueue(encoder.encode(output));controller.close();return;}
          output+=JSON.stringify(next.value)+'\n';
        }
        controller.enqueue(encoder.encode(output));
      }catch(error){controller.error(error);}
    },
    async cancel(){await iterator.return(undefined);},
  });
  return new Response(stream,{headers:{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'private, no-store'}});
});
