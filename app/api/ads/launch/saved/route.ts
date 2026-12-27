import { deleteAdWork, SavedBody, saveAdWork, savedAds } from '../../../../../server/ad-saved';
import { launchStep } from '../../../../../server/ad-launch';
import { HttpError, route } from '../../../../../server/http/route';

// Borrador propio y plantillas de la tienda para crear anuncios.
export const GET=route({access:'manager'},async({user})=>launchStep('saved',()=>savedAds(user)));
export const PUT=route({access:'manager',origin:'configured',body:SavedBody,invalidBody:'invalid_saved'},async({user,body})=>launchStep('saved',()=>saveAdWork(user,body)));
export const DELETE=route({access:'manager',origin:'configured'},async({user,url})=>{
  const template=url.searchParams.get('template');
  if(template!==null&&!/^\d{1,15}$/.test(template))throw new HttpError(400,'invalid_saved');
  await launchStep('saved',()=>deleteAdWork(user,template===null?null:Number(template)));
  return {ok:true};
});
