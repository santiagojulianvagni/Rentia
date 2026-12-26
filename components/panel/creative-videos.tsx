'use client';

import { useState } from 'react';
import { Play } from 'lucide-react';
import type { VideoShare, VideoSplit } from '../../lib/creative-videos';
import '../../app/panel/area-retencion.css';

const FIRST=4;

// La imagen del video o, si Meta no la da (o ya venció), un ícono.
function Thumb({src}:{src:string|null}) {
  const [broken,setBroken]=useState(false);
  return <span className="p-cvThumb" aria-hidden="true">{src&&!broken?<img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setBroken(true)}/>:<Play/>}</span>;
}

// En la tarjeta: qué video se llevó la plata, porque la imagen del anuncio puede ser de otro.
export function VideosBox({split,onOpen}:{split:VideoSplit;onOpen:()=>void}) {
  return <button type="button" className="p-vrBox p-cvBox" onClick={onOpen}>
    <span><small>{`${split.videos.length} videos`}</small><b>Ver cada uno</b></span>
    <div><Thumb src={(split.seller||split.leader).thumbnail}/><p>{split.summary}</p></div>
  </button>;
}

export function VideosDetail({split,scaling,money}:{split:VideoSplit;scaling:boolean;money:(value:number)=>string}) {
  const [all,setAll]=useState(false);
  const {seller}=split;
  const list=all||split.videos.length<=FIRST+1?split.videos:split.videos.slice(0,FIRST);
  const sales=split.videos.reduce((sum,video)=>sum+video.purchases,split.rest?.purchases||0);
  const row=(video:VideoShare,index:number)=><li key={video.id}>
    <Thumb src={video.thumbnail}/>
    <div className="p-cvName"><b title={video.name}>{video.name}</b>{index>=0&&video===seller&&<span className="p-chip p-g">El que más vendió</span>}<i className="p-cvBar"><i style={{width:`${Math.max(1,Math.min(100,video.share*100))}%`}}/></i></div>
    <dl>
      <div><dt>Gasto</dt><dd className="p-mono">{money(video.spend)}<small>{video.share<.005?'menos del 1 %':`${Math.round(video.share*100)} %`}</small></dd></div>
      <div><dt>Compras</dt><dd className="p-mono">{Math.round(video.purchases).toLocaleString('es-AR')}</dd></div>
      <div><dt>Ganancia estimada</dt><dd className={`p-mono ${video.profit===null?'':video.profit>=0?'p-pos':'p-neg'}`}>{video.profit===null?'—':money(video.profit)}</dd></div>
    </dl>
  </li>;
  return <section className="p-cvDetail">
    <h4>Qué video se llevó el gasto y las ventas</h4>
    <p>{split.summary}</p>
    {scaling&&seller&&sales>0&&seller.purchases/sales>=2/3&&<p className="p-cvAdvice">Si le vas a poner más plata, tené en cuenta que el resultado es de ese video y no de todo el anuncio.</p>}
    <ul>{list.map(row)}{split.rest&&(list.length===split.videos.length)&&row(split.rest,-1)}</ul>
    {list.length<split.videos.length&&<button type="button" className="p-linkBtn" onClick={()=>setAll(true)}>{`Ver los ${split.videos.length} videos`}</button>}
    <p className="p-sub p-vrFoot">Meta decide cuánto gasta en cada video. De los que gastaron poco todavía no se puede saber si venden.</p>
  </section>;
}
