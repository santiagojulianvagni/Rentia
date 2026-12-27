import { LIMITS } from '../../../../../lib/ad-launch';
import { fetchLibrary, finishVideo, sendVideoChunk, startVideo, uploadAdImage, videoStatus } from '../../../../../lib/meta-launch';
import { launchAccount, launchStep } from '../../../../../server/ad-launch';
import { HttpError, route } from '../../../../../server/http/route';

export const maxDuration=60;
const digits=(value:string|null)=>{if(!value||!/^\d{1,40}$/.test(value))throw new HttpError(400,'invalid_media');return value;};
async function bytesOf(request:Request,max:number) {
  if(Number(request.headers.get('content-length')||0)>max)throw new HttpError(413,'media_too_big');
  const bytes=new Uint8Array(await request.arrayBuffer());
  if(!bytes.length)throw new HttpError(400,'invalid_media');
  if(bytes.length>max)throw new HttpError(413,'media_too_big');
  return bytes;
}

// Biblioteca de fotos y videos de la cuenta; con ?video=, si Meta ya terminó de preparar ese video.
export const GET=route({access:'manager'},async({user,url})=>launchStep('library',async()=>{
  const account=await launchAccount(user),video=url.searchParams.get('video');
  return video===null?{items:await fetchLibrary(user.id,account.id)}:{status:await videoStatus(user.id,digits(video))};
}));

// Sube una foto, o un video por partes, a la biblioteca de la cuenta publicitaria. Rentia no guarda el archivo.
export const POST=route({access:'manager',origin:'configured'},async({user,url,request})=>launchStep('media',async()=>{
  const account=await launchAccount(user),query=url.searchParams,step=query.get('step');
  if(step==='image'){
    const bytes=await bytesOf(request,LIMITS.chunkBytes);
    const jpg=bytes[0]===0xff&&bytes[1]===0xd8,png=bytes[0]===0x89&&bytes[1]===0x50;
    if(!jpg&&!png)throw new HttpError(400,'invalid_media');
    return {hash:await uploadAdImage(user.id,account.id,bytes)};
  }
  if(step==='start'){
    const size=Number(digits(query.get('size')));
    if(!size||size>LIMITS.videoBytes)throw new HttpError(413,'media_too_big');
    return startVideo(user.id,account.id,size);
  }
  if(step==='chunk')return sendVideoChunk(user.id,account.id,digits(query.get('session')),Number(digits(query.get('start'))),await bytesOf(request,LIMITS.chunkBytes));
  if(step==='finish'){await finishVideo(user.id,account.id,digits(query.get('session')),(query.get('title')||'Video').slice(0,100));return {ok:true};}
  throw new HttpError(400,'invalid_media');
}));
