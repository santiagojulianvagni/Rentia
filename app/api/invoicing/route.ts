import { after } from 'next/server';
import { route } from '../../../server/http/route';
import { invoiceInBackground, invoicingView } from '../../../server/arca-invoicing';

// Facturación electrónica (ARCA): configuración de la tienda y sus comprobantes.
export const GET=route({},async({user})=>{
  after(()=>invoiceInBackground(user.id));
  return invoicingView(user.id);
});
