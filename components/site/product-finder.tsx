'use client';

// Buscador de la página de Producto: por palabra, por pregunta o por dónde vende la tienda. Sin buscar,
// muestra todas las funciones por grupo; al buscar, solo las que responden. Las tarjetas llegan armadas del servidor.
import { useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Search, X } from 'lucide-react';
import { searchProduct, type StoreKey } from '../../lib/product-search';

export type FinderItem = { href: string; label: string; text: string; keywords: string; about: string; stores: StoreKey[]; icon: ReactNode; mini: ReactNode; isNew?: boolean };
export type FinderGroup = { title: string; text: string; items: FinderItem[] };

const QUESTIONS: [string, string[]][] = [
  ['¿Cuánto me queda de cada venta?', ['ganancia-real', 'productos']],
  ['¿Qué campaña me hace perder plata?', ['publicidad', 'creativos']],
  ['¿Cuándo me quedo sin stock?', ['inventario', 'resumen-semanal-y-alertas']],
  ['¿Cuánto tengo que vender este mes?', ['flujo-de-caja', 'estado-de-resultados']],
  ['¿Qué tengo que despachar hoy?', ['despachos-mercado-libre']],
  ['¿A qué precio publico en Mercado Libre?', ['simulador-de-precio']],
  ['¿El Hot Sale me dejó ganancia?', ['eventos-especiales']],
];
const STORES: [StoreKey, string, string][] = [
  ['tiendanube', '/brands/tiendanube-icon.png', 'Tiendanube'], ['shopify', '/brands/shopify.svg', 'Shopify'], ['mercadolibre', '/brands/mercado-libre-icon.png', 'Mercado Libre'],
];

const Card = ({ item }: { item: FinderItem }) => <Link href={item.href} className="pfCard">
  {item.mini}
  <b>{item.icon}{item.label}{item.isNew && <em>Nuevo</em>}</b><small>{item.text}</small>
</Link>;

export default function ProductFinder({ groups }: { groups: FinderGroup[] }) {
  const [query, setQuery] = useState('');
  const [question, setQuestion] = useState<number | null>(null);
  const [store, setStore] = useState<StoreKey | null>(null);
  const results = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const all = useMemo(() => groups.flatMap(group => group.items), [groups]);
  const sellsHere = (item: FinderItem) => !store || item.stores.includes(store);
  const searching = question !== null || query.trim() !== '';
  const matches = question !== null
    ? QUESTIONS[question][1].flatMap(slug => all.find(item => item.href === `/producto/${slug}`) ?? [])
    : searchProduct(all, query);
  const found = matches.filter(sellsHere);
  const storeName = STORES.find(([key]) => key === store)?.[2];
  const visible = groups.map(group => ({ ...group, items: group.items.filter(sellsHere) })).filter(group => group.items.length > 0);
  const count = searching ? found.length : visible.reduce((sum, group) => sum + group.items.length, 0);

  const clear = () => { setQuery(''); setQuestion(null); input.current?.focus(); };
  const ask = (index: number) => {
    const next = question === index ? null : index;
    setQuestion(next); setQuery('');
    // En el celular la respuesta queda abajo de la pantalla: la acercamos.
    if (next !== null && results.current && results.current.getBoundingClientRect().top > innerHeight * .65) results.current.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };

  return <>
    <div className="shell pfSearch" role="search">
      <div className="pfField">
        <Search aria-hidden="true"/>
        <input ref={input} type="text" enterKeyHint="search" autoComplete="off" aria-label="Buscar una función de Rentia" placeholder="Probá con stock, envíos o facturas" maxLength={80} value={query} onChange={event => { setQuery(event.target.value); setQuestion(null); }} onKeyDown={event => { if (event.key === 'Escape') clear(); if (event.key === 'Enter') event.currentTarget.blur(); }}/>
        {searching && <button type="button" onClick={clear} aria-label="Borrar la búsqueda"><X aria-hidden="true"/></button>}
      </div>
      <div className="pfAsk">{QUESTIONS.map(([text], index) => <button key={text} type="button" aria-pressed={question === index} onClick={() => ask(index)}>{text}</button>)}</div>
      <div className="pfStores" role="group" aria-label="Dónde vendés"><span>Vendo en</span>
        {STORES.map(([key, logo, name]) => <button key={key} type="button" aria-pressed={store === key} onClick={() => setStore(store === key ? null : key)}><img src={logo} alt=""/>{name}</button>)}
      </div>
    </div>

    <div className="shell pfResults" ref={results}>
      <p className="pfCount" aria-live="polite">{(searching || store) && count > 0 ? <span>{count === 1 ? '1 función' : `${count} funciones`}</span> : ''}</p>
      {searching
        ? found.length > 0
          ? <div className="pfGrid">{found.map(item => <Card key={item.label} item={item}/>)}</div>
          : matches.length > 0
          ? <div className="pfNone"><b>Esa función no es para {storeName}.</b><p>Sirve si vendés en {matches[0].stores.map(key => STORES.find(entry => entry[0] === key)![2]).join(' o ')}.</p><div><button type="button" className="pnGhost" onClick={() => setStore(null)}>Verla igual</button></div></div>
          : <div className="pfNone"><b>No encontramos esa función.</b><p>Probá con otra palabra, o escribinos y te decimos si Rentia lo hace.</p><div><button type="button" className="pnGhost" onClick={() => { clear(); setStore(null); }}>Ver todas</button><a className="pnGhost" href="mailto:hola@rentiaapp.com">Escribinos</a></div></div>
        : visible.map(group => <section key={group.title} className="pfGroup">
          <header><h2>{group.title}</h2><p>{group.text}</p></header>
          <div className="pfGrid">{group.items.map(item => <Card key={item.label} item={item}/>)}</div>
        </section>)}
    </div>
  </>;
}
