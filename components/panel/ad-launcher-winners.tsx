'use client';

import { Image as ImageIcon } from 'lucide-react';
import type { AnalyzedCreative } from '../../lib/creative-analysis';
import { useSeesProfit } from '../../app/panel/shared';

export type WinnersState={state:'loading'|'ready'|'failed';ads:AnalyzedCreative[]};
export const WINNER_DAYS=90;

// Anuncios que ya dejaron ganancia, para volver a lanzarlos tal cual en otra campaña.
export default function AdLauncherWinners({winners,chosen,full,money,hasMargin,onToggle,onRetry}:{winners:WinnersState;chosen:string[];full:boolean;money:(value:number)=>string;hasMargin:boolean;onToggle:(id:string)=>void;onRetry:()=>void}) {
  const profit=useSeesProfit();
  if(!profit)return <div className="p-empty">Los anuncios que más ganaron los ve quien tiene acceso a la ganancia. Podés subir fotos y videos nuevos.</div>;
  if(!hasMargin)return <div className="p-empty">Cargá el costo de tus productos y te mostramos qué anuncios dejan ganancia.</div>;
  if(winners.state==='loading')return <div className="p-empty" role="status">Buscando tus anuncios que más ganaron…</div>;
  if(winners.state==='failed')return <div className="p-empty"><p>No pudimos leer tus anuncios de Meta.</p><button type="button" className="p-btn p-small" onClick={onRetry}>Probar de nuevo</button></div>;
  if(!winners.ads.length)return <div className="p-empty">{`En los últimos ${WINNER_DAYS} días ningún anuncio dejó ganancia. Probá con fotos y videos nuevos.`}</div>;
  return <>
    <p className="p-sub p-lz-lead">Los que más ganancia te dejaron. Salen tal cual, con su texto y su link.</p>
    <ul className="p-lz-sets p-lz-wins">{winners.ads.map(ad=>{const on=chosen.includes(ad.adId);return <li key={ad.adId}><label><input type="checkbox" checked={on} disabled={!on&&full} onChange={()=>onToggle(ad.adId)}/>
      <span className="p-lz-thumb">{ad.thumbnail?<img src={ad.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<ImageIcon aria-hidden="true"/>}</span>
      <span><b translate="no">{ad.name}</b><small className="p-sub"><span>{ad.purchases===1?'1 venta':`${Math.round(ad.purchases)} ventas`}</span> · <span>{`Gastó ${money(ad.spend)}`}</span></small></span>
      <strong className="p-pos"><small>Deja</small> {money(ad.profit||0)}</strong></label></li>;})}</ul>
    <small className="p-sub">{`Ganancia estimada de los últimos ${WINNER_DAYS} días, con las ventas que informa Meta.`}</small>
  </>;
}
