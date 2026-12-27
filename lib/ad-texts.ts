import type { NewCampaign } from './ad-campaign';
import { LIMITS, type AdFormat, type LaunchMedia } from './ad-launch';
import { pricesInText } from './ad-launch-checks';
import { uniqueName } from './ad-media';

// Textos del lanzador: varias versiones para las mismas fotos, el borrador y las plantillas. Cálculo puro.
export const MAX_VERSIONS=5,NOTE_CHARS=300;
export type AdVersion={label:string;message:string};
export type TemplateData={versions:AdVersion[];title:string;link:string;productKey:string;untouched:boolean;adsets:string[];campaign:NewCampaign|null};
export type SavedTemplate={id:number;name:string;data:TemplateData};
export type DraftAsset={name:string;kind:AdFormat;width:number;media:LaunchMedia};
export type DraftCard=DraftAsset&{title:string;link:string};
export type DraftPiece={name:string;feed:DraftAsset|null;vertical:DraftAsset|null;cards:DraftCard[]};
export type DraftData=TemplateData&{pieces:DraftPiece[];winners:string[]};
export type SavedDraft={at:string;data:DraftData};

// Con varios textos, el nombre del anuncio dice cuál lleva: así se ve cuánta ganancia dejó cada uno.
export function versionNames(base:string,labels:string[]) {
  const names:string[]=[];
  for(const label of labels){
    const tail=labels.length>1?` · ${label.trim().slice(0,40)||'Texto'}`:'';
    names.push(uniqueName(`${base.trim().slice(0,LIMITS.name-tail.length).trim()}${tail}`,names,LIMITS.name));
  }
  return names;
}

// (Se busca sin tildes ni mayúsculas.) Lo que Renti no puede prometer por su cuenta. Solo pasa si lo dice la descripción del producto o la persona.
const CLAIMS=/\d+\s*%|\bgratis\b|\bsin cargo\b|\bcuotas?\b|\bdescuentos?\b|\b\d+\s*x\s*\d+\b|\bgarant\w+|\bofertas?\b|\bpromo\w*|\bliquidaci\w+|\bsolo (?:por )?hoy\b|\bultim[oa]s\b|\bdevoluci\w+|\bcertificad\w+|\bclinicamente\b|\bnumero 1\b|\bcura\w*\b/gi;
const plain=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ');
export function inventedClaims(text:string,source:string,prices:number[]) {
  const known=plain(source),told=pricesInText(source);
  const claims=[...plain(text).matchAll(CLAIMS)].map(match=>match[0]).filter(claim=>!known.includes(claim));
  const wrong=pricesInText(text).filter(price=>![...prices,...told].some(value=>Math.abs(value-price)<1)).map(price=>`$ ${price}`);
  return [...claims,...wrong];
}

const clean=(value:unknown,max:number)=>typeof value==='string'?value.replace(/\r/g,'').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g,' ').replace(/ +/g,' ').replace(/\n{3,}/g,'\n\n').trim().slice(0,max):'';
// Lo que devolvió Renti, sin lo que inventó ni lo repetido. Pide cuatro versiones y se queda con las primeras tres que sirven.
export function cleanCopy(value:unknown,source:string,prices:number[]):{versions:AdVersion[];title:string} {
  const data=(value&&typeof value==='object'?value:{}) as {versions?:unknown;title?:unknown},versions:AdVersion[]=[];
  for(const item of Array.isArray(data.versions)?data.versions as Record<string,unknown>[]:[]){
    const label=clean(item?.label,40),message=clean(item?.message,400);
    if(!label||!message||inventedClaims(message,source,prices).length||versions.some(row=>row.message===message))continue;
    versions.push({label:uniqueName(label,versions.map(row=>row.label),40),message});
    if(versions.length===3)break;
  }
  const title=clean(data.title,LIMITS.title).replace(/\n/g,' ');
  return {versions,title:title&&!inventedClaims(title,source,prices).length?title:''};
}

export const draftIsEmpty=(data:DraftData)=>!data.pieces.length&&!data.winners.length&&!data.versions.some(row=>row.message.trim());
