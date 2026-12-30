// Fotos de los productos de ejemplo de la portada (public/productos). Envases genéricos hechos para Rentia: no son de
// ninguna marca. El nombre del producto va siempre escrito al lado, así que la foto no se lee en voz alta.
export type ProductArtKind = 'eye' | 'cream' | 'gift' | 'sun' | 'micellar' | 'toner';

export default function ProductArt({ kind }: { kind: ProductArtKind }) {
  return <span className="psArt" aria-hidden="true"><img src={`/productos/${kind}.webp`} alt="" width="224" height="224" loading="lazy" decoding="async"/></span>;
}
