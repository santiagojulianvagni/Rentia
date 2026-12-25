// Búsqueda de funciones en la página de Producto. Sin acentos ni mayúsculas, y sin las palabras que no
// dicen nada ("cuánto", "mi", "de"). Primero las que tienen todas las palabras; si no hay, las que tienen alguna.
export type StoreKey = 'tiendanube' | 'shopify' | 'mercadolibre';
export type Searchable = { label: string; text: string; keywords: string; about: string };

const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (value: string) => plain(value).split(/[^a-z0-9]+/).filter(Boolean);
const SKIP = new Set('a al algo como con cual cuales cuando cuanta cuantas cuanto cuantos de del donde el en es esta este hay la las lo los me mi mis necesito o para por puedo que quiero quien rentia saber se si sin son su sus te tengo tiene tienen tienda tu tus un una ver y'.split(' '));
// "campañas" encuentra "campaña" y "costos" encuentra "costo".
const root = (word: string) => word.length > 4 ? word.replace(/(es|s)$/, '') : word;
const WEIGHT = { label: 8, keywords: 6, text: 3, about: 1 } as const;

export function searchProduct<T extends Searchable>(items: T[], query: string): T[] {
  const every = words(query);
  const meaningful = every.filter(word => !SKIP.has(word));
  const wanted = (meaningful.length ? meaningful : every).map(root);
  if (!wanted.length) return [];
  const scored = items.map((item, index) => {
    const fields = (Object.keys(WEIGHT) as (keyof typeof WEIGHT)[]).map(field => [words(item[field]), WEIGHT[field]] as const);
    const points = wanted.map(word => Math.max(0, ...fields.map(([list, weight]) => list.some(entry => entry.startsWith(word)) ? weight : 0)));
    return { item, index, hits: points.filter(Boolean).length, score: points.reduce((sum, value) => sum + value, 0) };
  });
  const full = scored.filter(entry => entry.hits === wanted.length);
  return (full.length ? full : scored.filter(entry => entry.hits > 0)).sort((a, b) => b.score - a.score || a.index - b.index).map(entry => entry.item);
}
