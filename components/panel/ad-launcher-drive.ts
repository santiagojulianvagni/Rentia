import type { DrivePicker } from '../../lib/ad-launch';
import { problem } from './ad-launcher-api';

// Elegir fotos y videos de Google Drive. Todo pasa en el navegador: la persona da permiso solo para los archivos
// que marca, se bajan a su dispositivo y siguen el mismo camino que los demás. Rentia no guarda ese permiso.
type Doc={id:string;name:string;mimeType:string};
type View={setMimeTypes(types:string):View;setIncludeFolders(on:boolean):View;setSelectFolderEnabled(on:boolean):View};
type Builder={addView(view:View):Builder;setOAuthToken(token:string):Builder;setDeveloperKey(key:string):Builder;setAppId(id:string):Builder;setLocale(locale:string):Builder;enableFeature(feature:unknown):Builder;setCallback(done:(data:{action:string;docs?:Doc[]})=>void):Builder;build():{setVisible(on:boolean):void}};
type Google={
  accounts:{oauth2:{initTokenClient(options:{client_id:string;scope:string;callback:(answer:{access_token?:string;error?:string})=>void;error_callback:(error:{type:string})=>void}):{requestAccessToken():void}}};
  picker:{PickerBuilder:new()=>Builder;DocsView:new()=>View;Feature:{MULTISELECT_ENABLED:unknown};Action:{PICKED:string;CANCEL:string}};
};
const browser=()=>window as unknown as {google:Google;gapi:{load(name:string,done:()=>void):void}};
const SCOPE='https://www.googleapis.com/auth/drive.file',TYPES='image/jpeg,image/png,video/mp4,video/quicktime';

const loaded=new Map<string,Promise<void>>();
function script(src:string) {
  const known=loaded.get(src);
  if(known)return known;
  const next=new Promise<void>((resolve,reject)=>{
    const tag=document.createElement('script');tag.src=src;tag.async=true;tag.onload=()=>resolve();
    tag.onerror=()=>{loaded.delete(src);tag.remove();reject(problem('No pudimos abrir Google Drive. Fijate si tu navegador lo está bloqueando y probá de nuevo.'));};
    document.head.append(tag);
  });
  loaded.set(src,next);
  return next;
}
// El permiso se reutiliza mientras dure (una hora), sin guardarlo en ningún lado.
let permit={value:'',until:0};
function askPermit(clientId:string):Promise<string> {
  if(permit.until>Date.now())return Promise.resolve(permit.value);
  return new Promise((resolve,reject)=>{
    browser().google.accounts.oauth2.initTokenClient({client_id:clientId,scope:SCOPE,
      callback:answer=>{if(!answer.access_token){reject(problem('Google no dio el permiso para elegir archivos.'));return;}permit={value:answer.access_token,until:Date.now()+50*60_000};resolve(answer.access_token);},
      error_callback:error=>error.type==='popup_closed'?resolve(''):reject(problem('Tu navegador frenó la ventana de Google. Permitila y probá de nuevo.')),
    }).requestAccessToken();
  });
}

export async function pickFromDrive(config:DrivePicker,onProgress:(done:number,total:number)=>void):Promise<File[]> {
  await Promise.all([script('https://accounts.google.com/gsi/client'),script('https://apis.google.com/js/api.js')]);
  await new Promise<void>(resolve=>browser().gapi.load('picker',resolve));
  const token=await askPermit(config.clientId);
  if(!token)return [];
  const {picker}=browser().google;
  const docs=await new Promise<Doc[]>(resolve=>{
    const view=new picker.DocsView().setIncludeFolders(true).setSelectFolderEnabled(false).setMimeTypes(TYPES);
    new picker.PickerBuilder().addView(view).setOAuthToken(token).setDeveloperKey(config.apiKey).setAppId(config.appId).setLocale('es-419').enableFeature(picker.Feature.MULTISELECT_ENABLED)
      .setCallback(data=>{if(data.action===picker.Action.PICKED)resolve(data.docs||[]);else if(data.action===picker.Action.CANCEL)resolve([]);}).build().setVisible(true);
  });
  const files:File[]=[];
  for(const [index,doc] of docs.entries()){
    onProgress(index+1,docs.length);
    const response=await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.id)}?alt=media`,{headers:{authorization:`Bearer ${token}`}}).catch(()=>null);
    if(response?.status===401)permit={value:'',until:0};
    if(!response?.ok)throw problem(`No pudimos traer “${doc.name}” de Google Drive. Probá de nuevo.`);
    files.push(new File([await response.blob()],doc.name,{type:doc.mimeType}));
  }
  return files;
}
