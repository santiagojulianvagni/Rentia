// Plantilla nueva de las páginas de producto (/producto/<slug>): portada, pantalla que se puede
// tocar, "Hoy / Con Rentia", cómo se calcula, bloques propios, preguntas, "Seguí explorando" y cierre.
import Link from 'next/link';
import { ArrowDown, ArrowRight, Check, ChevronRight, Lock, Mail, X } from 'lucide-react';
import SiteHeader from './site-header';
import SiteFooter from './site-footer';
import SiteEffects from './site-effects';
import { productMenu } from './product-menu';
import { featureMinis } from './feature-pages/minis';
import type { Brand, FeaturePageData } from './feature-pages/types';

const BRANDS: Record<Brand, [string, string]> = {
  tiendanube: ['/brands/tiendanube-icon.png', 'Tiendanube'], shopify: ['/brands/shopify.svg', 'Shopify'], mercadolibre: ['/brands/mercado-libre-icon.png', 'Mercado Libre'],
  meta: ['/brands/meta.png', 'Meta Ads'], google: ['/brands/google-ads.png', 'Google Ads'], tiktok: ['/brands/tiktok.png', 'TikTok Ads'],
};
const titleCase = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();

export default function FeaturePage({ page }: { page: FeaturePageData }) {
  const href = `/producto/${page.slug}`;
  const column = productMenu.find(item => item.items.some(entry => entry.href === href));
  const current = column?.items.find(entry => entry.href === href);
  const menuItem = (slug: string) => productMenu.flatMap(item => item.items).find(entry => entry.href === `/producto/${slug}`);
  return <main className="rl pn">
    <SiteEffects/>
    <SiteHeader/>
    <div className="shell pnTop">
      <nav className="pnCrumbs" aria-label="Estás en"><Link href="/producto">Producto</Link>{column && <><ChevronRight aria-hidden="true"/><span>{titleCase(column.title)}</span></>}<ChevronRight aria-hidden="true"/><b>{current?.label ?? page.tag}</b></nav>
      {column && <nav className="pnSiblings" aria-label="Funciones del mismo grupo">{column.items.map(item => { const Icon = item.icon; return <Link key={item.href} href={item.href} className={item.href === href ? 'on' : ''} aria-current={item.href === href ? 'page' : undefined}><Icon aria-hidden="true"/>{item.label}</Link>; })}</nav>}
    </div>

    <section className="shell pnHero">
      <span className="tag">{page.tag}</span>
      <h1>{page.heading[0]}<br/><em>{page.heading[1]}</em></h1>
      <p>{page.lead}</p>
      <div className="pnCtas"><Link className="button" href="/registro">Probar Rentia gratis <ArrowRight aria-hidden="true"/></Link><a className="pnGhost" href="#pantalla">Ver cómo se ve <ArrowDown aria-hidden="true"/></a></div>
      <div className="pnWorks"><span>Funciona con</span>{page.worksWith.map(brand => <img key={brand} src={BRANDS[brand][0]} alt={BRANDS[brand][1]} title={BRANDS[brand][1]}/>)}<i/><small>14 días gratis · Sin tarjeta · Plan Gratis hasta 100 órdenes</small></div>
    </section>

    <section className="shell pnScreen" id="pantalla">{page.screen}</section>

    {page.vs && <section className="shell pnBlock">
      <h2>{page.vs.title ?? 'Lo que cambia con Rentia'}</h2>
      <div className="pnVs">
        <div className="pnVsCol"><b>Hoy, con planillas</b>{page.vs.today.map(text => <p key={text}><X aria-hidden="true"/>{text}</p>)}</div>
        <div className="pnVsCol good"><b>Con Rentia</b>{page.vs.rentia.map(text => <p key={text}><Check aria-hidden="true"/>{text}</p>)}</div>
      </div>
    </section>}

    {page.calc && <section className="shell pnBlock">
      <h2>{page.calc.title ?? 'Cómo se calcula, sin letra chica'}</h2>
      <p className="pnLead">{page.calc.lead}</p>
      <div className="pnCalc" style={{ gridTemplateColumns: `repeat(${page.calc.items.length},1fr)` }}>{page.calc.items.map(([label, value, source], index) => <div key={label} className={index === page.calc!.items.length - 1 ? 'total' : ''}><small>{label}</small><b>{value}</b>{source && <em>{source}</em>}</div>)}</div>
      {page.calc.note && <p className="pnCalcNote">{page.calc.note}</p>}
    </section>}

    {page.features && <section className="shell pnFeatures">{page.features.map((feature, index) => <div key={feature.title} className={`pnFeat${index % 2 ? ' rev' : ''}`}>
      <div className="pnFeatText"><span className="tag">{String(index + 1).padStart(2, '0')}</span><h3>{feature.title}</h3><p>{feature.text}</p></div>
      {feature.visual}
    </div>)}</section>}

    <section className="shell pnBlock pnFaq">
      <h2>Preguntas frecuentes</h2>
      <div>{page.faq.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
    </section>

    {page.more.length > 0 && <section className="shell pnBlock">
      <h2>Seguí explorando</h2>
      <div className="pnMore">{page.more.map(slug => { const item = menuItem(slug); const mini = featureMinis[slug]; if (!item) return null; const Icon = item.icon; return <Link key={slug} href={item.href}>
        {mini ? <div className="pnMini"><b>{mini.label}</b>{mini.visual}</div> : <div className="pnMini pnMiniIcon"><Icon aria-hidden="true"/></div>}
        <b>{item.label}</b><small>{item.text}</small><span>Ver detalle <ArrowRight aria-hidden="true"/></span>
      </Link>; })}</div>
    </section>}

    <section className="shell pnClose">
      <h2>{page.close.title}</h2>
      <p>{page.close.text}</p>
      <div className="pnCtas"><Link className="button" href="/registro">Probar 14 días gratis <ArrowRight aria-hidden="true"/></Link><a className="pnGhost" href="mailto:hola@rentiaapp.com"><Mail aria-hidden="true"/>Escribinos</a></div>
      <small><Lock aria-hidden="true"/>Sin tarjeta · Rentia no cambia tus precios, stock ni campañas</small>
    </section>
    <SiteFooter/>
  </main>;
}
