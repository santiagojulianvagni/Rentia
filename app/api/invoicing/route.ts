import { after } from 'next/server';
import { route } from '../../../server/http/route';
import { invoiceInBackground } from '../../../server/arca-invoicing';
import { invoicingView } from '../../../server/arca-view';
import { INVOICE_TABS, type InvoiceTab } from '../../../lib/invoice-list';
import { invoiceFilters } from './filters';

// Facturación electrónica (ARCA): configuración de la tienda y sus comprobantes, con los filtros de la pantalla.
// Al entrar se arman las ventas nuevas; mientras la pantalla mira el avance (?poll=1) solo se sigue emitiendo.
export const GET=route({},async({user,url})=>{
  const tab=url.searchParams.get('tab') as InvoiceTab|null,page=Number(url.searchParams.get('page'))||1,poll=url.searchParams.has('poll'),view=await invoicingView(user.id,new Date(),{...invoiceFilters(url),tab:tab&&INVOICE_TABS.includes(tab)?tab:undefined,page:Math.min(1000,Math.max(1,Math.floor(page)))});
  if(!poll||view.summary.sending)after(()=>invoiceInBackground(user.id,poll?{queue:false}:{}));
  return view;
});
