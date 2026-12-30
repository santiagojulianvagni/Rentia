import type { MetadataRoute } from 'next';
import { productMenu } from '../components/site/product-menu';
import { siteOrigin } from '../lib/site-origin';
import { comparisons, guides } from '../lib/guides';

const PAGES=['','/en','/pt','/producto','/blog','/registro','/terminos','/privacidad','/baja','/arrepentimiento'];

export default function sitemap():MetadataRoute.Sitemap {
  const origin=siteOrigin();
  return [...PAGES,...productMenu.flatMap(column=>column.items.map(item=>item.href)),...guides.map(guide=>`/blog/${guide.slug}`),...comparisons.map(item=>`/comparar/${item.slug}`)]
    .map(path=>({url:`${origin}${path}`,changeFrequency:path?'monthly':'weekly',priority:path?0.6:1}));
}
