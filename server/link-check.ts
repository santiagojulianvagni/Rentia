import { lookup as dnsLookup } from 'node:dns';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import type { LinkState } from '../lib/ad-launch-checks';

// Abre el link de un anuncio para ver si funciona. La dirección la escribe la persona, así que solo se
// entra a sitios públicos por https: nunca a direcciones internas, ni aunque un dominio apunte a una.
const internal=new BlockList();
for(const [net,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]] as const)internal.addSubnet(net,bits,'ipv4');
export const publicAddress=(address:string)=>isIP(address)===4&&!internal.check(address,'ipv4');

export function openableLink(value:string) {
  try { const url=new URL(value);return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&url.hostname.includes('.')&&!isIP(url.hostname)?url:null; } catch { return null; }
}
// La dirección se revisa en el momento de conectar, no antes: así no puede cambiar en el medio.
const safeLookup:LookupFunction=(hostname,options,callback)=>{
  dnsLookup(hostname,{family:4,all:true},(error,found)=>{
    const address=error?undefined:found[0]?.address;
    if(!address||!found.every(item=>publicAddress(item.address))){callback(error||Object.assign(new Error('internal address'),{code:'EACCES'}),'',4);return;}
    if(options.all)callback(null,[{address,family:4}]);else callback(null,address,4);
  });
};
export type Visit=(url:URL)=>Promise<{status:number;location:string}>;
const visit:Visit=url=>new Promise((resolve,reject)=>{
  const request=httpsRequest(url,{lookup:safeLookup,timeout:8000,headers:{accept:'text/html','user-agent':'Mozilla/5.0 (compatible; LinkCheck/1.0)'}},response=>{
    resolve({status:response.statusCode||0,location:response.headers.location||''});response.destroy();
  });
  request.on('timeout',()=>request.destroy(new Error('timeout')));request.on('error',reject);request.end();
});

export async function checkLink(value:string,open:Visit=visit):Promise<LinkState> {
  let url=openableLink(value);
  try {
    for(let step=0;url&&step<5;step++){
      const {status,location}=await open(url);
      if(status>=300&&status<400&&location){url=openableLink(new URL(location,url).href);continue;}
      return status>=200&&status<300?'ok':[404,410].includes(status)?'broken':'unknown';
    }
    return 'unknown';
  } catch(error) { return (error as {code?:string}).code==='ENOTFOUND'?'broken':'unknown'; }
}
