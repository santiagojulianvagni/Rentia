import type { LosingAd } from '../launched-ads';
import { APP_URL, render, type Block, type Email } from './templates';

// Aviso de anuncios creados desde Rentia que gastan más de lo que dejan sus ventas.
const hello=(name:string|null)=>{const first=(name||'').trim().split(/\s+/)[0];return first?`¡Hola, ${first}!`:'¡Hola!';};

export function losingAdsEmail(input:{ownerName:string|null;storeName:string;currency:string;ads:LosingAd[]}):Email|null {
  const {ads}=input;
  if(!ads.length)return null;
  const money=(value:number)=>new Intl.NumberFormat('es-AR',{style:'currency',currency:input.currency,maximumFractionDigits:0}).format(value);
  const title=ads.length===1?'Un anuncio está perdiendo plata':`${ads.length} anuncios están perdiendo plata`;
  const blocks:Block[]=[
    {kind:'p',text:`Estos anuncios de ${input.storeName} ya gastaron más de lo que dejaron sus ventas:`},
    {kind:'rows',rows:ads.slice(0,8).map(ad=>[ad.name,`gastó ${money(ad.spend)} y pierde ${money(ad.lost)}`] as [string,string])},
    {kind:'p',text:'Los podés pausar desde Rentia, en Publicidad, dentro de «Meta Ads», en «Crear anuncios». Rentia no pausa nada por su cuenta.'},
  ];
  return {subject:title,...render({
    preheader:'Fijate si conviene pausarlos.',eyebrow:'Publicidad',title,greeting:hello(input.ownerName),blocks,
    cta:{label:'Ver mis anuncios',url:`${APP_URL}/panel?section=publicidad`},
    note:'Es una estimación con las ventas que informa Meta y los costos que cargaste. Cada anuncio se avisa una sola vez.',
  })};
}
