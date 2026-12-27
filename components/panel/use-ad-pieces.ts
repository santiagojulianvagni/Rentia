'use client';

import { useEffect, useRef, useState } from 'react';
import { fileProblem, LIMITS, suggestedAdName, type AdFormat, type LaunchMedia, type LibraryItem } from '../../lib/ad-launch';
import { mediaTitle, pairMedia, shapeOf, uniqueName, type MediaShape } from '../../lib/ad-media';
import type { DraftAsset, DraftCard, DraftPiece } from '../../lib/ad-texts';
import { failureOf, fileSize, uploadFile, videoReady, type Failure } from './ad-launcher-api';

// Archivos del lanzador y los anuncios que se arman con ellos: cada anuncio es una pieza con su versión
// para el inicio, su versión vertical, o las dos; o un carrusel, con sus fotos en orden (cards).
export type Asset={key:string;name:string;kind:AdFormat;shape:MediaShape;width:number;preview:string;playable:boolean;state:'busy'|'ready'|'error';label:string;media:LaunchMedia|null;failure:Failure|null;file:File|null;videoId:string};
// file: de qué archivo se habla, si es de uno solo.
export type Notice={file:string;text:string};
export type Card={asset:string;title:string;link:string};
export type Piece={key:string;name:string;feed:string|null;vertical:string|null;cards:Card[]};
type State={assets:Record<string,Asset>;pieces:Piece[]};
const EMPTY:State={assets:{},pieces:[]};
// Todos los archivos de un anuncio.
export const filesOf=(piece:Piece)=>[piece.feed,piece.vertical,...piece.cards.map(card=>card.asset)].filter((key):key is string=>Boolean(key));
const both=filesOf;

export function useAdPieces(today:string) {
  const [state,setState]=useState<State>(EMPTY);
  const [notices,setNotices]=useState<Notice[]>([]);
  const alive=useRef(new Set<string>()),queue=useRef<(()=>Promise<void>)[]>([]),working=useRef(0),previews=useRef<string[]>([]);
  useEffect(()=>{const keys=alive.current,urls=previews.current;return ()=>{keys.clear();urls.forEach(url=>URL.revokeObjectURL(url));};},[]);

  const patch=(key:string,values:Partial<Asset>)=>setState(current=>current.assets[key]?{...current,assets:{...current.assets,[key]:{...current.assets[key],...values}}}:current);
  // De a dos archivos por vez, para no saturar la conexión ni a Meta.
  function next() {
    while(working.current<2&&queue.current.length){
      const job=queue.current.shift()!;working.current++;
      void job().finally(()=>{working.current--;next();});
    }
  }
  function send(asset:Asset) {
    alive.current.add(asset.key);
    queue.current.push(async()=>{
      const progress={step:(label:string)=>patch(asset.key,{label}),alive:()=>alive.current.has(asset.key)};
      if(!progress.alive())return;
      try {
        const media=asset.file?await uploadFile(asset.file,asset.kind,progress):await videoReady(asset.videoId,progress);
        if(media)patch(asset.key,{state:'ready',label:'',media,file:null});
      } catch(error) { patch(asset.key,{state:'error',label:'',failure:failureOf(error)}); }
    });
    next();
  }

  // Suma archivos y los junta de a pares; también prueba con los anuncios que tenían una sola versión.
  // Con `into`, el archivo va a ese anuncio (el botón «Agregar vertical»).
  function place(added:Asset[],into?:{piece:string;shape:MediaShape}) {
    const target=into&&added[0];
    if(target&&target.shape!==into.shape){setNotices([{file:target.name,text:into.shape==='vertical'?'Ese archivo no es vertical. Tiene que ser alto y angosto, de 1080 × 1920.':'Ese archivo es vertical. Para el inicio usá uno cuadrado o de 1080 × 1350.'}]);return;}
    setState(current=>{
      const mine=target&&current.pieces.find(piece=>piece.key===into.piece),partner=mine&&current.assets[both(mine)[0]];
      if(mine&&partner&&!mine[into.shape]&&partner.kind===target.kind)return {assets:{...current.assets,[target.key]:target},pieces:current.pieces.map(piece=>piece.key===mine.key?{...piece,[into.shape]:target.key}:piece)};
      const assets={...current.assets,...Object.fromEntries(added.map(asset=>[asset.key,asset]))};
      const single=current.pieces.filter(piece=>both(piece).length===1),pieces=current.pieces.map(piece=>({...piece}));
      for(const pair of pairMedia([...single.map(piece=>assets[both(piece)[0]]),...added])){
        const known=pieces.find(piece=>both(piece).some(key=>key===pair.feed||key===pair.vertical));
        if(known){known.feed=pair.feed;known.vertical=pair.vertical;continue;}
        const asset=assets[(pair.feed||pair.vertical)!];
        const name=uniqueName(suggestedAdName(mediaTitle(asset.name,pieces.length+1),asset.kind,today),pieces.map(piece=>piece.name),LIMITS.name);
        pieces.push({key:crypto.randomUUID(),name,cards:[],...pair});
      }
      return {assets,pieces};
    });
    added.forEach(asset=>{if(asset.state==='busy')send(asset);else alive.current.add(asset.key);});
  }
  const room=LIMITS.ads*2-Object.keys(state.assets).length;
  async function addFiles(files:File[],into?:{piece:string;shape:MediaShape}) {
    const messages:Notice[]=[],added:Asset[]=[];
    for(const file of into?files.slice(0,1):files){
      const wrong=fileProblem(file.type,file.size);
      if(wrong){messages.push({file:file.name,text:wrong});continue;}
      if(added.length>=room){messages.push({file:'',text:'Llegaste al máximo de archivos por vez. Creá estos y después seguí con los demás.'});break;}
      const kind:AdFormat=file.type.startsWith('video/')?'video':'image',preview=URL.createObjectURL(file);previews.current.push(preview);
      const size=await fileSize(preview,kind);
      added.push({key:crypto.randomUUID(),name:file.name,kind,shape:shapeOf(size.width,size.height,file.name),width:size.width,preview,playable:kind==='image'||size.width>0,state:'busy',label:'En espera',media:null,failure:null,file,videoId:''});
    }
    setNotices(messages.slice(0,5));
    if(added.length)place(added,into);
  }
  function addLibrary(items:LibraryItem[]) {
    setNotices([]);
    place(items.slice(0,Math.max(0,room)).map((item):Asset=>({
      key:crypto.randomUUID(),name:item.name,kind:item.kind,shape:shapeOf(item.width,item.height,item.name),width:item.width,preview:item.picture,playable:false,
      state:item.kind==='image'?'ready':'busy',label:item.kind==='image'?'':'En espera',media:item.kind==='image'?{id:item.id,cover:''}:null,failure:null,file:null,videoId:item.kind==='video'?item.id:'',
    })));
  }
  // Vuelve a armar los anuncios de un borrador: los archivos ya están en Meta, solo faltan sus miniaturas.
  function restore(saved:DraftPiece[],library:LibraryItem[]) {
    const assets:Record<string,Asset>={};
    const bring=(item:DraftAsset|null,shape:MediaShape)=>{
      if(!item)return null;
      const key=crypto.randomUUID(),picture=library.find(row=>row.kind===item.kind&&row.id===item.media.id)?.picture||'';
      assets[key]={key,name:item.name,kind:item.kind,shape,width:item.width,preview:picture,playable:false,state:'ready',label:'',media:item.media,failure:null,file:null,videoId:''};
      return key;
    };
    const pieces=saved.map(piece=>({key:crypto.randomUUID(),name:piece.name,feed:bring(piece.feed,'feed'),vertical:bring(piece.vertical,'vertical'),cards:piece.cards.map(card=>({asset:bring(card,'feed')!,title:card.title,link:card.link}))})).filter(piece=>both(piece).length>0);
    setNotices([]);setState({assets,pieces});
  }
  // Lo que se puede guardar en el borrador: lo que ya terminó de subirse.
  const saved=():DraftPiece[]=>state.pieces.map(piece=>{
    const keep=(key:string|null):DraftAsset|null=>{const asset=key?state.assets[key]:null;return asset?.media?{name:asset.name.slice(0,300),kind:asset.kind,width:asset.width,media:asset.media}:null;};
    return {name:piece.name.slice(0,LIMITS.name),feed:keep(piece.feed),vertical:keep(piece.vertical),cards:piece.cards.flatMap((card):DraftCard[]=>{const asset=keep(card.asset);return asset?[{...asset,title:card.title.slice(0,LIMITS.title),link:card.link.slice(0,LIMITS.link)}]:[];})};
  }).filter(piece=>piece.feed||piece.vertical||piece.cards.length>1);
  function remove(pieceKey:string) {
    const piece=state.pieces.find(item=>item.key===pieceKey);
    if(!piece)return;
    both(piece).forEach(key=>alive.current.delete(key));
    setState(current=>({assets:Object.fromEntries(Object.entries(current.assets).filter(([key])=>!both(piece).includes(key))),pieces:current.pieces.filter(item=>item.key!==pieceKey)}));
  }
  const rename=(pieceKey:string,name:string)=>setState(current=>({...current,pieces:current.pieces.map(piece=>piece.key===pieceKey?{...piece,name}:piece)}));
  function split(pieceKey:string) {
    setState(current=>({...current,pieces:current.pieces.flatMap(piece=>piece.key!==pieceKey||!piece.feed||!piece.vertical?[piece]:[{...piece,vertical:null},{key:crypto.randomUUID(),name:uniqueName(piece.name,current.pieces.map(item=>item.name),LIMITS.name),feed:null,vertical:piece.vertical,cards:[]}])}));
  }
  // Junta fotos sueltas en un solo anuncio que se desliza. De cada una se usa la del inicio, o la vertical si no hay otra.
  function carousel(pieceKeys:string[]) {
    setState(current=>{
      const chosen=pieceKeys.flatMap(key=>current.pieces.filter(piece=>piece.key===key&&!piece.cards.length)).slice(0,LIMITS.cards);
      if(chosen.length<2)return current;
      const cards=chosen.map((piece):Card=>({asset:(piece.feed||piece.vertical)!,title:'',link:''})),used=new Set(cards.map(card=>card.asset)),spare=chosen.flatMap(both).filter(key=>!used.has(key));
      const others=current.pieces.filter(piece=>!chosen.includes(piece));
      return {assets:Object.fromEntries(Object.entries(current.assets).filter(([key])=>!spare.includes(key))),pieces:[...others,{key:crypto.randomUUID(),name:uniqueName(suggestedAdName(`Anuncio ${others.length+1}`,'carousel',today),others.map(piece=>piece.name),LIMITS.name),feed:null,vertical:null,cards}]};
    });
  }
  // Deshace el carrusel: cada foto vuelve a ser un anuncio.
  const loose=(cards:Card[],assets:Record<string,Asset>,taken:string[]):Piece[]=>cards.map((card,index)=>{
    const asset=assets[card.asset],name=uniqueName(suggestedAdName(mediaTitle(asset.name,taken.length+index+1),asset.kind,today),taken,LIMITS.name);taken=[...taken,name];
    return {key:crypto.randomUUID(),name,feed:asset.shape==='feed'?asset.key:null,vertical:asset.shape==='vertical'?asset.key:null,cards:[]};
  });
  const undo=(pieceKey:string)=>setState(current=>({...current,pieces:current.pieces.flatMap(piece=>piece.key===pieceKey?loose(piece.cards,current.assets,current.pieces.filter(item=>item!==piece).map(item=>item.name)):[piece])}));
  const editCard=(pieceKey:string,index:number,values:Partial<Card>)=>setState(current=>({...current,pieces:current.pieces.map(piece=>piece.key===pieceKey?{...piece,cards:piece.cards.map((card,position)=>position===index?{...card,...values}:card)}:piece)}));
  const moveCard=(pieceKey:string,index:number,by:number)=>setState(current=>({...current,pieces:current.pieces.map(piece=>{
    if(piece.key!==pieceKey||!piece.cards[index+by])return piece;
    const cards=[...piece.cards];[cards[index],cards[index+by]]=[cards[index+by],cards[index]];return {...piece,cards};
  })}));
  function join(pieceKey:string,otherKey:string) {
    setState(current=>{
      const other=current.pieces.find(piece=>piece.key===otherKey);
      return other?{...current,pieces:current.pieces.filter(piece=>piece.key!==otherKey).map(piece=>piece.key===pieceKey?{...piece,feed:piece.feed||other.feed,vertical:piece.vertical||other.vertical}:piece)}:current;
    });
  }
  function retry(assetKey:string) {
    const asset=state.assets[assetKey];
    if(!asset)return;
    patch(assetKey,{state:'busy',label:'En espera',failure:null});send(asset);
  }
  function clear() { alive.current.clear();queue.current=[];setState(EMPTY);setNotices([]); }
  // Con cuáles se puede unir: la misma clase de archivo y justo la versión que le falta.
  const mates=(piece:Piece)=>{
    const keys=both(piece);if(keys.length!==1)return [];
    const kind=state.assets[keys[0]].kind;
    return state.pieces.filter(other=>other.key!==piece.key&&both(other).length===1&&Boolean(other.feed)!==Boolean(piece.feed)&&state.assets[both(other)[0]].kind===kind);
  };
  return {...state,notices,carousel,undo,editCard,moveCard,restore,saved,addFiles,addLibrary,remove,rename,split,join,retry,clear,mates};
}
export type AdPieces=ReturnType<typeof useAdPieces>;
