import Link from 'next/link';
import { ArrowRight, ChevronDown, Globe, Menu } from 'lucide-react';
import { productMenu } from './product-menu';
import { LANG_NAME, LANG_PATH, LANGS, landingCopy, type Lang } from '../../lib/landing-i18n';

// The product menu links to pages that exist only in Spanish; the English and
// Portuguese home pages point to their own product tour instead.
export default function SiteHeader({ home = false, lang = 'es' }: { home?: boolean; lang?: Lang }) {
  const t = landingCopy[lang].nav;
  const anchor = lang !== 'es' || home ? '' : '/';
  return <header className="nav" id="nav">
    <div className="shell navIn">
      <Link className="brand" href={lang === 'es' ? '/' : LANG_PATH[lang]} aria-label={t.home}><img src="/favicon.svg" alt=""/>Rentia</Link>
      <nav className="navLinks" aria-label="Principal">
        {lang === 'es' ? <div className="menuWrap">
          <button className="menuBtn" type="button" aria-haspopup="true">{t.product} <ChevronDown aria-hidden="true"/></button>
          <div className="mega">
            <div className="megaIntro"><span>{t.explore}</span><small>{t.exploreSub}</small></div>
            <div className="megaGrid">{productMenu.map(column => <div className="megaCol" key={column.title}>
              <span className="megaHead">{column.title}</span>
              {column.items.map(item => {
                const Icon = item.icon;
                return <Link href={item.href} key={item.label}><i><Icon aria-hidden="true"/></i><span><b>{item.label}{item.isNew && <em className="megaNew">Nuevo</em>}</b><small>{item.text}</small></span></Link>;
              })}
            </div>)}</div>
            <Link className="megaAll" href="/producto"><span><b>{t.seeAll}</b><small>{t.seeAllSub}</small></span><ArrowRight aria-hidden="true"/></Link>
          </div>
        </div> : <a href="#tour">{t.product}</a>}
        <a href={`${anchor}#integraciones`}>{t.integrations}</a>
        <a href={`${anchor}#precios`}>{t.pricing}</a>
        <a href={`${anchor}#faq`}>{t.faq}</a>
        {lang === 'es' && <Link href="/blog">{t.blog}</Link>}
      </nav>
      <div className="navActions">
        <details className="langPick">
          <summary aria-label={`${t.language}: ${LANG_NAME[lang]}`}><Globe aria-hidden="true"/>{lang.toUpperCase()}</summary>
          <div className="langMenu">{LANGS.map(item => <a key={item} href={LANG_PATH[item]} hrefLang={item} lang={item} aria-current={item === lang ? 'true' : undefined}>{LANG_NAME[item]}</a>)}
            {/* Las páginas internas existen solo en español: avisamos que el cambio de idioma lleva al inicio. */}
            {!home && <small className="langNote">Esta página está solo en español. Los otros idiomas te llevan al inicio.</small>}</div>
        </details>
        <Link className="login" href="/ingresar">{t.login}</Link><Link className="button small" href="/registro">{t.signup}</Link>
        {/* Menú para pantallas chicas (sin JavaScript): las secciones y el ingreso, que arriba no entran. */}
        <details className="mobileMenu">
          <summary aria-label={t.menu}><Menu aria-hidden="true"/></summary>
          <nav className="mobilePanel" aria-label={t.menu}>
            {/* En español, "Producto" despliega la misma lista de funciones que el menú grande de la compu. */}
            {lang === 'es' ? <details className="mobileProduct">
              <summary>{t.product}<ChevronDown aria-hidden="true"/></summary>
              <div className="mobileProductList">
                {productMenu.map(column => <div className="mobileProductCol" key={column.title}>
                  <span className="mobileProductHead">{column.title}</span>
                  {column.items.map(item => {
                    const Icon = item.icon;
                    return <Link href={item.href} key={item.label}><i><Icon aria-hidden="true"/></i><span><b>{item.label}{item.isNew && <em className="megaNew">Nuevo</em>}</b><small>{item.text}</small></span></Link>;
                  })}
                </div>)}
                <Link className="mobileProductAll" href="/producto">{t.seeAll}<ArrowRight aria-hidden="true"/></Link>
              </div>
            </details> : <Link href={`${LANG_PATH[lang]}#tour`}>{t.product}</Link>}
            <a href={`${anchor}#integraciones`}>{t.integrations}</a>
            <a href={`${anchor}#precios`}>{t.pricing}</a>
            <a href={`${anchor}#faq`}>{t.faq}</a>
            {lang === 'es' && <Link href="/blog">{t.blog}</Link>}
            <Link className="mobileLogin" href="/ingresar">{t.login}</Link>
            {/* En celulares muy chicos el selector de idioma no entra arriba: va acá. */}
            <div className="mobileLangs">{LANGS.map(item => <a key={item} href={LANG_PATH[item]} hrefLang={item} lang={item} aria-current={item === lang ? 'true' : undefined}>{LANG_NAME[item]}</a>)}</div>
          </nav>
        </details>
      </div>
    </div>
  </header>;
}
