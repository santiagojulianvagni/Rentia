// Dibujos de los productos de ejemplo de la portada. Sin degradados con id, así se pueden repetir en la misma página.
export type ProductArtKind = 'eye' | 'cream' | 'gift' | 'sun' | 'micellar' | 'toner';

const shapes: Record<ProductArtKind, React.ReactNode> = {
  eye: <><rect x="20" y="7" width="8" height="8" rx="2" fill="#d9c9ff"/><rect x="18" y="14" width="12" height="4" rx="1.5" fill="#8f76d6"/><rect x="16" y="18" width="16" height="23" rx="4" fill="#f4efff"/><rect x="16" y="26" width="16" height="8" fill="#b7a2ee"/><path d="M27 18h1a4 4 0 0 1 4 4v15a4 4 0 0 1-4 4h-1z" fill="#4b3a86" opacity=".16"/><rect x="18.4" y="20.5" width="1.8" height="17" rx=".9" fill="#fff"/></>,
  cream: <><rect x="10" y="13" width="28" height="10" rx="3" fill="#21b8a8"/><rect x="10" y="13" width="28" height="3" rx="1.5" fill="#7ae6d8"/><path d="M12 23h24v12a5 5 0 0 1-5 5H17a5 5 0 0 1-5-5z" fill="#f7fbfb"/><rect x="12" y="27" width="24" height="7" fill="#d3efe9"/><path d="M31 23h5v12a5 5 0 0 1-5 5z" fill="#0d5d63" opacity=".15"/><rect x="18" y="29.6" width="12" height="1.8" rx=".9" fill="#21b8a8"/></>,
  gift: <><rect x="10" y="20" width="28" height="20" rx="3" fill="#ff8fa0"/><rect x="8" y="15" width="32" height="7" rx="2" fill="#ffb3be"/><rect x="21" y="15" width="6" height="25" fill="#fff3e2"/><path d="M24 15c-6 0-10-2-9-6 1-3 7-2 9 6zM24 15c6 0 10-2 9-6-1-3-7-2-9 6z" fill="#fff3e2"/><path d="M32 20h6v17a3 3 0 0 1-3 3h-3z" fill="#8c2438" opacity=".16"/></>,
  sun: <><path d="M15 8h18l-2.5 26h-13z" fill="#ffd36b"/><path d="M15 8h18l-.3 3H15.3z" fill="#fff0c2"/><rect x="17" y="34" width="14" height="7" rx="2" fill="#f08b3c"/><circle cx="24" cy="20" r="4.4" fill="#fff7e0"/><circle cx="24" cy="20" r="2.4" fill="#f08b3c"/><path d="M29 8h4l-2.5 26H28z" fill="#8a4a08" opacity=".15"/></>,
  micellar: <><rect x="19" y="6" width="10" height="7" rx="2" fill="#3b8cff"/><rect x="21" y="12" width="6" height="4" fill="#a9cbff"/><path d="M15 22c0-4 3-6 6-6h6c3 0 6 2 6 6v16a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4z" fill="#e3f0ff"/><path d="M15 29h18v9a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4z" fill="#a9d2ff"/><path d="M29 17c2 .7 4 2.300 4 5v16a4 4 0 0 1-4 4z" fill="#1b4b8f" opacity=".14"/><rect x="17.500" y="21" width="1.800" height="16" rx=".9" fill="#fff"/></>,
  toner: <><rect x="21" y="5" width="6" height="8" rx="3" fill="#33485c"/><rect x="18.500" y="12" width="11" height="6" rx="1.500" fill="#c9d6e0"/><path d="M15 24c0-4 3-6 5-6h8c2 0 5 2 5 6v14a4 4 0 0 1-4 4H19a4 4 0 0 1-4-4z" fill="#d98a4a"/><rect x="15" y="26" width="18" height="9" fill="#fff1df"/><path d="M29 18.300c2 .8 4 2.600 4 5.700v14a4 4 0 0 1-4 4z" fill="#5b2a08" opacity=".2"/></>,
};

export default function ProductArt({ kind }: { kind: ProductArtKind }) {
  return <span className={`psArt ${kind}`} aria-hidden="true"><svg viewBox="0 0 48 48">{shapes[kind]}</svg></span>;
}
