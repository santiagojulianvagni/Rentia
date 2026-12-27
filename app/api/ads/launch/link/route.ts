import { tiendanubeProductForAd } from '../../../../../lib/tiendanube';
import { adControlAllowed } from '../../../../../server/ad-control';
import { HttpError, route } from '../../../../../server/http/route';

// Link público y precios de un producto de Tiendanube, para no tener que ir a buscarlo. Sin link, la persona lo pega.
export const GET=route({access:'manager'},async({user,url})=>{
  const product=url.searchParams.get('product')||'';
  if(!adControlAllowed(user))throw new HttpError(403,'forbidden');
  if(!/^\d{1,30}$/.test(product))throw new HttpError(400,'invalid_product');
  return tiendanubeProductForAd(user.id,product).then(({link,prices})=>({link,prices})).catch(()=>({link:'',prices:[]}));
});
