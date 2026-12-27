import { LIMITS, validLink } from '../../../../../lib/ad-launch';
import { checkLaunch, launchStep } from '../../../../../server/ad-launch';
import { HttpError, route } from '../../../../../server/http/route';

export const maxDuration=60;
// Revisión antes de crear: si la cuenta de Meta está al día y si el link del anuncio abre.
export const POST=route({access:'manager',origin:'configured'},async({user,request})=>{
  const {link}=await request.json().catch(()=>({})) as {link?:unknown};
  if(typeof link!=='string'||link.length>LIMITS.link||link&&!validLink(link))throw new HttpError(400,'invalid_ad');
  return launchStep('check',()=>checkLaunch(user,link.trim()));
});
