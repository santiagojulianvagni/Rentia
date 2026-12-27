'use client';

import { useRef, useState } from 'react';
import { Check, Image as ImageIcon, Images, Play, Plus, Trash2, Unlink, Upload } from 'lucide-react';
import { LIMITS, type LibraryItem } from '../../lib/ad-launch';
import type { MediaShape } from '../../lib/ad-media';
import { call, failureOf, LAUNCH_API, type Failure } from './ad-launcher-api';
import { Refusal } from './ad-launcher-preview';
import RpSelect from './rp-select';
import type { AdPieces, Asset, Piece } from './use-ad-pieces';

const ACCEPT='image/jpeg,image/png,video/mp4,video/quicktime';
export function AssetMedia({asset,controls=false}:{asset:Asset;controls?:boolean}) {
  if(!asset.preview)return <ImageIcon aria-hidden="true"/>;
  if(asset.kind==='video'&&asset.preview.startsWith('blob:'))return asset.playable?<video src={asset.preview} muted playsInline preload="metadata" controls={controls}/>:<Play aria-hidden="true"/>;
  return <img src={asset.preview} alt="" loading="lazy" referrerPolicy="no-referrer"/>;
}

function Slot({asset,shape,onAdd,onRetry}:{asset:Asset|null;shape:MediaShape;onAdd:()=>void;onRetry:(key:string)=>void}) {
  const place=shape==='feed'?'Inicio':'Historia';
  if(!asset)return <button type="button" className={`p-lz-slot p-lz-missing p-lz-${shape}`} onClick={onAdd}><Plus aria-hidden="true"/>{shape==='feed'?'Agregar la del inicio':'Agregar vertical'}</button>;
  return <figure className={`p-lz-slot p-lz-${shape}`}><AssetMedia asset={asset}/><figcaption>{place}</figcaption>
    {asset.state==='busy'&&<span className="p-lz-busy" role="status">{asset.label}</span>}
    {asset.state==='error'&&<button type="button" className="p-lz-busy p-neg" onClick={()=>onRetry(asset.key)}>Falló. Reintentar</button>}
  </figure>;
}

function PieceCard({piece,pieces,onPick}:{piece:Piece;pieces:AdPieces;onPick:(shape:MediaShape)=>void}) {
  const feed=piece.feed?pieces.assets[piece.feed]:null,vertical=piece.vertical?pieces.assets[piece.vertical]:null;
  const mates=pieces.mates(piece),failed=[feed,vertical].find(asset=>asset?.failure)?.failure;
  return <li className="p-lz-piece">
    <div className="p-lz-pair"><Slot asset={feed} shape="feed" onAdd={()=>onPick('feed')} onRetry={pieces.retry}/><Slot asset={vertical} shape="vertical" onAdd={()=>onPick('vertical')} onRetry={pieces.retry}/></div>
    <span className="p-input"><input aria-label="Nombre del anuncio" value={piece.name} maxLength={LIMITS.name} onChange={event=>pieces.rename(piece.key,event.target.value)}/></span>
    {!piece.name.trim()&&<small className="p-neg" role="alert">Ponele un nombre al anuncio.</small>}
    {failed&&<small className="p-neg" role="alert">{failed.meta?.message||failed.text}</small>}
    <div className="p-lz-pieceFoot">
      {feed&&vertical?<button type="button" className="p-linkBtn" onClick={()=>pieces.split(piece.key)}><Unlink aria-hidden="true"/>Separar</button>
        :mates.length>0?<span className="p-input"><RpSelect value="" aria-label="Unir con otro archivo" onChange={event=>event.target.value&&pieces.join(piece.key,event.target.value)}><option value="">Unir con…</option>{mates.map(mate=><option key={mate.key} value={mate.key}>{mate.name}</option>)}</RpSelect></span>:<span/>}
      <button type="button" className="p-linkBtn" onClick={()=>pieces.remove(piece.key)}><Trash2 aria-hidden="true"/>Quitar</button>
    </div>
  </li>;
}

// Paso 1: subir todo junto o elegir de lo que ya está en Meta.
export default function AdLauncherMedia({pieces}:{pieces:AdPieces}) {
  const [library,setLibrary]=useState<LibraryItem[]|'loading'|null>(null),[chosen,setChosen]=useState<string[]>([]);
  const [failure,setFailure]=useState<Failure|null>(null),[over,setOver]=useState(false);
  const picker=useRef<HTMLInputElement>(null),single=useRef<HTMLInputElement>(null),into=useRef<{piece:string;shape:MediaShape}|undefined>(undefined);
  const files=Object.keys(pieces.assets).length,count=pieces.pieces.length;
  async function openLibrary() {
    if(library){setLibrary(null);return;}
    setLibrary('loading');setFailure(null);setChosen([]);
    try { setLibrary((await call<{items:LibraryItem[]}>(`${LAUNCH_API}/media`)).items); }
    catch(error) { setLibrary(null);setFailure(failureOf(error)); }
  }
  const id=(item:LibraryItem)=>`${item.kind}:${item.id}`;
  const actions=<div className="p-lz-actions"><button type="button" className={`p-btn p-small${count?'':' p-primary'}`} onClick={()=>picker.current?.click()}><Upload aria-hidden="true"/>{count?'Sumar archivos':'Elegir archivos'}</button><button type="button" className="p-btn p-small" aria-expanded={Boolean(library)} onClick={()=>void openLibrary()}><Images aria-hidden="true"/>Elegir de Meta</button></div>;
  return <section className="p-card p-reveal"
    onDragOver={event=>{event.preventDefault();setOver(true);}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setOver(false);}}
    onDrop={event=>{event.preventDefault();setOver(false);void pieces.addFiles([...event.dataTransfer.files]);}}>
    <input ref={picker} type="file" multiple accept={ACCEPT} hidden onChange={event=>{const list=[...event.target.files||[]];event.target.value='';void pieces.addFiles(list);}}/>
    <input ref={single} type="file" accept={ACCEPT} hidden onChange={event=>{const list=[...event.target.files||[]];event.target.value='';void pieces.addFiles(list,into.current);}}/>
    {count===0?<div className={`p-lz-drop${over?' p-on':''}`}><Upload aria-hidden="true"/><h3>Soltá acá todas tus fotos y videos</h3><p className="p-sub">Con cada uno se arma un anuncio. Si subís la misma pieza en dos tamaños, las juntamos.</p>{actions}<small className="p-sub">Fotos JPG o PNG, y videos MP4 o MOV de hasta 300 MB.</small></div>
      :<div className={`p-lz-mediaHead${over?' p-on':''}`}><div><h3>{files===count?`${count} ${count===1?'anuncio':'anuncios'}`:`${files} archivos, ${count} ${count===1?'anuncio':'anuncios'}`}</h3><p className="p-sub">La del inicio va en el muro. La vertical, en historias y reels.</p></div>{actions}</div>}
    {pieces.notices.map((notice,index)=><p key={index} className="p-neg p-lz-notice" role="alert">{notice.file&&<><b translate="no">{notice.file}</b> </>}<span>{notice.text}</span></p>)}
    <Refusal failure={failure}/>
    {library==='loading'?<p className="p-sub p-lz-notice">Buscando tus fotos y videos…</p>:library&&(library.length?<div className="p-lz-libraryBox"><ul className="p-lz-library">{library.map(item=>{const on=chosen.includes(id(item));return <li key={id(item)}><button type="button" aria-pressed={on} onClick={()=>setChosen(on?chosen.filter(key=>key!==id(item)):[...chosen,id(item)])} title={item.name}><span className="p-lz-thumb">{item.picture?<img src={item.picture} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<ImageIcon aria-hidden="true"/>}{on?<Check aria-hidden="true"/>:item.kind==='video'&&<Play aria-hidden="true"/>}</span><small>{item.name}</small></button></li>;})}</ul>
      <button type="button" className="p-btn p-primary p-small" disabled={!chosen.length} onClick={()=>{pieces.addLibrary(library.filter(item=>chosen.includes(id(item))));setLibrary(null);}}>{chosen.length?`Agregar ${chosen.length}`:'Elegí uno o más'}</button></div>:<p className="p-sub p-lz-notice">Todavía no hay fotos ni videos en tu cuenta de Meta.</p>)}
    {count>0&&<ul className="p-lz-pieces">{pieces.pieces.map(piece=><PieceCard key={piece.key} piece={piece} pieces={pieces} onPick={shape=>{into.current={piece:piece.key,shape};single.current?.click();}}/>)}</ul>}
  </section>;
}
