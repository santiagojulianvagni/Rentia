import type { ReactNode } from 'react';

// Página de una función de Rentia en la web (/producto/<slug>), con la plantilla nueva:
// portada, pantalla que se puede tocar, comparación, cómo se calcula, bloques propios,
// preguntas, "Seguí explorando" y cierre. Cada bloque es opcional salvo portada y pantalla.
export type Brand = 'tiendanube' | 'shopify' | 'mercadolibre' | 'meta' | 'google' | 'tiktok';
export type FeaturePageData = {
  slug: string;
  title: string;                       // <title> y meta
  description: string;                 // meta description
  tag: string;                         // etiqueta arriba del título
  heading: [string, string];           // título en dos partes: la segunda va en color
  lead: string;
  worksWith: Brand[];
  screen: ReactNode;                   // la pantalla que se puede tocar (componente de cliente)
  vs?: { today: string[]; rentia: string[]; title?: string };
  calc?: { title?: string; lead: string; items: [string, string, string][]; note?: ReactNode };
  features?: { title: string; text: string; visual: ReactNode }[];
  faq: [string, string][];
  more: string[];                      // slugs de otras funciones para "Seguí explorando"
  close: { title: string; text: string };
};
