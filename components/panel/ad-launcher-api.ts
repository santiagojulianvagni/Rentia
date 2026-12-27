import type { AdRefusal } from '../../lib/ad-control';
import { adLaunchError, LIMITS, nextChunk, type AdFormat, type LaunchMedia } from '../../lib/ad-launch';

// Pedidos del lanzador de anuncios: subir archivos a Meta y entender sus rechazos.
export const LAUNCH_API='/api/ads/launch';
export type Failure={text:string;meta:AdRefusal|null;code:string};
export class LaunchFailure extends Error { failure:Failure;constructor(failure:Failure){super(failure.text);this.failure=failure;} }
export const problem=(text:string,code='')=>new LaunchFailure({text,meta:null,code});
export const failureOf=(error:unknown):Failure=>error instanceof LaunchFailure?error.failure:{text:'Se cortó la conexión. Probá de nuevo.',meta:null,code:''};

export async function call<T>(url:string,init?:RequestInit):Promise<T> {
  const response=await fetch(url,{cache:'no-store',...init});
  const result=await response.json().catch(()=>({})) as T&{error?:string;meta?:AdRefusal};
  if(!response.ok)throw new LaunchFailure({text:adLaunchError(result.error),meta:result.meta||null,code:result.error||''});
  return result;
}
export const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

// Medidas de una foto o un video del dispositivo. Si el navegador no lo sabe abrir, 0.
export function fileSize(url:string,format:AdFormat):Promise<{width:number;height:number}> {
  return new Promise(resolve=>{
    const none=()=>resolve({width:0,height:0});
    if(format==='image'){const image=new Image();image.onload=()=>resolve({width:image.naturalWidth,height:image.naturalHeight});image.onerror=none;image.src=url;return;}
    const video=document.createElement('video');video.preload='metadata';video.muted=true;
    video.onloadedmetadata=()=>resolve({width:video.videoWidth,height:video.videoHeight});video.onerror=none;setTimeout(none,6000);video.src=url;
  });
}

// Una foto muy pesada se achica en el navegador antes de subirla.
async function lighter(file:File):Promise<Blob> {
  if(file.size<=LIMITS.imageBytes)return file;
  const bitmap=await createImageBitmap(file),scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('image')),'image/jpeg',.9));
}

type Progress={step:(label:string)=>void;alive:()=>boolean};
const LATER='Meta sigue preparando el video. En unos minutos lo vas a encontrar en tu biblioteca.';
// Si Meta está saturado, se espera y se sigue solo.
async function patient<T>(run:()=>Promise<T>,{step,alive}:Progress):Promise<T> {
  for(let tries=0;;tries++){
    try { return await run(); }
    catch(error) { if(failureOf(error).code!=='meta_busy'||tries>=10||!alive())throw error;step('Meta pidió una pausa, seguimos en un minuto');await wait(60_000); }
  }
}
// Espera a que Meta termine de preparar el video y guarda su portada.
export async function videoReady(videoId:string,progress:Progress):Promise<LaunchMedia|null> {
  progress.step('Meta está preparando el video…');
  for(let tries=0;progress.alive();tries++){
    const {status,cover}=await patient(()=>call<{status:string;cover:string}>(`${LAUNCH_API}/media?step=cover&video=${videoId}`,{method:'POST'}),progress);
    if(status==='ready')return {id:videoId,cover};
    if(status==='error')throw problem(adLaunchError('video_failed'));
    if(tries>=25)throw problem(LATER);
    await wait(tries<3?5000:15_000);
  }
  return null;
}
export async function uploadFile(file:File,format:AdFormat,progress:Progress):Promise<LaunchMedia|null> {
  const {step,alive}=progress;
  step('Subiendo…');
  if(format==='image'){
    const body=await lighter(file);
    return {id:(await patient(()=>call<{hash:string}>(`${LAUNCH_API}/media?step=image`,{method:'POST',body}),progress)).hash,cover:''};
  }
  const started=await patient(()=>call<{session:string;videoId:string;start:number;end:number}>(`${LAUNCH_API}/media?step=start&size=${file.size}`,{method:'POST'}),progress);
  let {start,end}=started;
  for(let chunk=nextChunk(start,end,file.size);chunk;chunk=nextChunk(start,end,file.size)){
    if(!alive())return null;
    const part=chunk,sent=await patient(()=>call<{start:number;end:number}>(`${LAUNCH_API}/media?step=chunk&session=${started.session}&start=${part.start}`,{method:'POST',body:file.slice(part.start,part.end)}),progress);
    if(!(sent.start>start))throw problem('Meta no recibió bien el video. Subilo en Meta y elegilo desde tu biblioteca.');
    ({start,end}=sent);
    step(`Subiendo… ${Math.min(100,Math.round(start/file.size*100))} %`);
  }
  await call(`${LAUNCH_API}/media?step=finish&session=${started.session}&title=${encodeURIComponent(file.name.slice(0,100))}`,{method:'POST'});
  return videoReady(started.videoId,progress);
}
