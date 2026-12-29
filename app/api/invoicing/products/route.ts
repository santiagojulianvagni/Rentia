import { after } from 'next/server';
import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { invoiceInBackground } from '../../../../server/arca-invoicing';
import { changeProductIva, productIvaList } from '../../../../server/arca-view';
import { IVA_RATES, type IvaRate } from '../../../../lib/arca/rules';

// IVA por producto: los que tienen uno distinto al general, o los que coinciden con la búsqueda.
export const GET=route({},async({user,url})=>({products:await productIvaList(user.id,(url.searchParams.get('q')||'').slice(0,80))}));

const Body=z.object({provider:z.enum(['tiendanube','shopify','mercadolibre']),id:z.string().min(1).max(120),rate:z.number().refine(value=>(IVA_RATES as readonly number[]).includes(value)).nullable()});
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_product'},async({user,body})=>{
  if(!await changeProductIva(user.id,body.provider,body.id,body.rate as IvaRate|null)) throw new HttpError(404,'product_not_found');
  after(()=>invoiceInBackground(user.id));
  return {ok:true};
});
