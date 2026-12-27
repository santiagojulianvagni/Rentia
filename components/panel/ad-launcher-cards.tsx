'use client';

import { LIMITS } from '../../lib/ad-launch';
import { AssetMedia } from './ad-launcher-media';
import type { AdPieces } from './use-ad-pieces';

// Título y link de cada foto de un carrusel. Vacíos, usan los de todos los anuncios.
export default function AdLauncherCards({pieces,title,wrong}:{pieces:AdPieces;title:string;wrong:React.ReactNode}) {
  const carousels=pieces.pieces.filter(piece=>piece.cards.length);
  if(!carousels.length)return null;
  return <section className="p-card p-reveal"><h3>Fotos del carrusel</h3><p className="p-sub p-lz-lead">Cada foto puede llevar a un producto distinto. Si no completás nada, usan el título y el link de arriba.</p>
    {carousels.map(piece=><ol key={piece.key} className="p-lz-cardRows" aria-label={piece.name}>{piece.cards.map((card,index)=><li key={card.asset}><span className="p-lz-thumb"><AssetMedia asset={pieces.assets[card.asset]}/></span><span>
      <span className="p-input"><input aria-label={`Título de la foto ${index+1}`} value={card.title} maxLength={LIMITS.title} placeholder={title.trim()||'Título'} onChange={event=>pieces.editCard(piece.key,index,{title:event.target.value})}/></span>
      <span className="p-input"><input type="url" inputMode="url" aria-label={`Link de la foto ${index+1}`} value={card.link} maxLength={LIMITS.link} placeholder="El mismo link" onChange={event=>pieces.editCard(piece.key,index,{link:event.target.value})}/></span></span></li>)}</ol>)}
    {wrong}
    <small className="p-sub">Meta puede mostrar primero las fotos que mejor funcionan.</small>
  </section>;
}
