'use client';

import { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import type { LaunchIdentity } from '../../lib/ad-launch';
import type { Failure } from './ad-launcher-api';
import { AssetMedia } from './ad-launcher-media';
import { filesOf, type AdPieces } from './use-ad-pieces';

export function Refusal({failure}:{failure:Failure|null}) {
  if(!failure)return null;
  return <div className="p-note p-warn p-lz-fail" role="alert"><b>{failure.text}</b>{failure.meta&&(failure.meta.message||failure.meta.code)&&<small>{failure.meta.message&&<><span>Respuesta de Meta:</span> <span>{failure.meta.message}</span> </>}{failure.meta.code&&<span>Código {failure.meta.code}</span>}</small>}</div>;
}

const PLACES=[['feed','Inicio'],['story','Historia'],['reel','Reel']] as const;
// Cómo va a quedar cada anuncio en el inicio, en historias y en reels.
export default function AdPreview({pieces,message,title,identity}:{pieces:AdPieces;message:string;title:string;identity:LaunchIdentity|null}) {
  const [place,setPlace]=useState<'feed'|'story'|'reel'>('feed'),[current,setCurrent]=useState('');
  const piece=pieces.pieces.find(item=>item.key===current)||pieces.pieces[0];
  const tall=place!=='feed',wanted=piece&&(tall?piece.vertical:piece.feed),cards=piece?.cards||[],key=wanted||piece?.feed||piece?.vertical||cards[0]?.asset,asset=key?pieces.assets[key]:null;
  const page=<p className="p-lz-page"><b translate={identity?.pageName?'no':undefined}>{identity?.pageName||'Tu página'}</b><small>Publicidad</small></p>;
  const copy=<p className="p-lz-copy" translate={message?'no':undefined}>{message||'Tu texto principal va acá.'}</p>;
  const media=<div className={`p-lz-media${wanted||cards.length?'':' p-lz-other'}`}>{asset?<AssetMedia key={asset.key} asset={asset} controls/>:<ImageIcon aria-hidden="true"/>}</div>;
  return <section className="p-card p-reveal"><div className="p-lz-previewHead"><h3>Así se va a ver</h3><div className="p-seg" role="group" aria-label="Dónde se ve">{PLACES.map(([value,label])=><button key={value} type="button" aria-pressed={place===value} className={place===value?'p-on':''} onClick={()=>setPlace(value)}>{label}</button>)}</div></div>
    {tall?<div className="p-lz-ad p-lz-tall">{media}{page}<div className="p-lz-bottom">{copy}<span>Comprar</span></div></div>
      :<div className="p-lz-ad">{page}{copy}{cards.length>0?<ol className="p-lz-strip" tabIndex={0} aria-label="Fotos del carrusel">{cards.map(card=>{const name=card.title.trim()||title;return <li key={card.asset}><div className="p-lz-media"><AssetMedia asset={pieces.assets[card.asset]}/></div><p className="p-lz-foot"><b translate={name?'no':undefined}>{name||'Título'}</b><span>Comprar</span></p></li>;})}</ol>:<>{media}<p className="p-lz-foot"><b translate={title?'no':undefined}>{title||'Título'}</b><span>Comprar</span></p></>}</div>}
    {pieces.pieces.length>1&&<div className="p-lz-dots" role="group" aria-label="Elegir anuncio">{pieces.pieces.map(item=><button key={item.key} type="button" aria-pressed={item===piece} aria-label={item.name} title={item.name} onClick={()=>setCurrent(item.key)}><AssetMedia asset={pieces.assets[filesOf(item)[0]]}/></button>)}</div>}
    <small className="p-sub"><span>Es una idea aproximada.</span> {identity&&<span>{identity.instagram?'Sale con tu página de Facebook y tu Instagram.':'Sale con tu página de Facebook.'}</span>}</small>
  </section>;
}
