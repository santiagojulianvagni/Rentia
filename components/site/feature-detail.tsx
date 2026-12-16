import Link from 'next/link';
import type { CSSProperties } from 'react';
import { ArrowRight, Check, ShieldCheck } from 'lucide-react';
import { findLandingFeature, landingFeatures, type FeatureVisual } from '../../lib/landing-features';
import { productMenu } from './product-menu';
import SiteHeader from './site-header';
import SiteFooter from './site-footer';
import SiteEffects from './site-effects';
import Words from './words';

// Página de una función del menú "Producto": mismo formato que las páginas principales, con una
// tarjeta de ejemplo armada con datos ilustrativos.
const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties;
const menuItems = productMenu.flatMap(column => column.items.map(item => ({ ...item, column: column.title })));
const itemFor = (slug: string) => menuItems.find(item => item.href === `/producto/${slug}`);

function Visual({ visual }: { visual: FeatureVisual }) {
  return <div className="fxCard">
    <div className="fxCardHead"><b>{visual.title}</b><span>{visual.badge}</span></div>
    <div className="fxCardRows">{visual.rows.map(([label, value, tone], index) => <div key={label} className="fxCardRow" style={delay(300 + index * 140)}><span>{label}</span><b className={tone ? `t-${tone}` : undefined}>{value}</b></div>)}</div>
    <div className="fxCardFoot"><span>{visual.foot[0]}</span><b className={visual.foot[2] ? `t-${visual.foot[2]}` : undefined}>{visual.foot[1]}</b></div>
  </div>;
}

export default function FeatureDetail({ slug }: { slug: string }) {
  const feature = findLandingFeature(slug);
  if (!feature) return null;
  const item = itemFor(slug);
  const Icon = item?.icon;
  // Relacionadas: las de la misma columna del menú (y si faltan, otras).
  const sameColumn = menuItems.filter(other => other.column === item?.column && other.href !== `/producto/${slug}`);
  const related = [...sameColumn, ...menuItems.filter(other => !sameColumn.includes(other) && other.href !== `/producto/${slug}`)].slice(0, 3);
  return <main className="rl">
    <div id="progress"/>
    <SiteEffects/>
    <SiteHeader/>
    <div className="shell pdTop">
      <Link className="back" href="/producto"><ArrowRight aria-hidden="true"/>Volver al producto</Link>
    </div>

    <section className="hero pdHero" aria-labelledby="detail-title">
      <div className="heroBg" aria-hidden="true"><div className="aurora a1"/><div className="aurora a2"/><div className="grid"/><div className="spot"/></div>
      <div className="shell heroGrid">
        <div className="heroCopy">
          <span className="pill fadeUp"><span className="dot"/>{Icon && <Icon aria-hidden="true" style={{ width: 15, height: 15, color: 'var(--cyan)' }}/>}{feature.tag}{feature.isNew && <b className="fxNew">Nuevo</b>}</span>
          <h1 id="detail-title"><Words text={feature.heading[0]}/><br/><em><Words text={feature.heading[1]} from={feature.heading[0].split(' ').length}/></em></h1>
          <p className="fadeUp" style={delay(650)}>{feature.description}</p>
          <div className="heroActions fadeUp" style={delay(800)}><Link className="button" href="/registro" data-magnetic>Probar Rentia gratis <ArrowRight aria-hidden="true"/></Link><a className="ghost" href="#como-funciona">Cómo funciona <span>↓</span></a></div>
          <div className="trust fadeUp" style={delay(950)}>{['14 días gratis', 'Sin tarjeta'].map(text => <span key={text}><Check className="tick" aria-hidden="true"/>{text}</span>)}</div>
        </div>
        <div className="fadeUp" style={delay(350)}>
          <div className="sceneCard" data-tilt>
            <div className="stageInner"><div className="stageBar"><i/><i/><i/><span>{feature.label} · ejemplo</span></div><Visual visual={feature.visual}/></div>
          </div>
          <p className="sceneNote">Vista ilustrativa. No son resultados de una tienda real.</p>
        </div>
      </div>
    </section>

    <section className="shell pdBenefits" aria-label="Qué podés hacer">{feature.benefits.map((benefit, index) => <div className="benefit" key={benefit} data-reveal style={delay(index * 120)}><i><Check aria-hidden="true"/></i><p>{benefit}</p></div>)}</section>

    <section className="section" id="como-funciona">
      <div className="shell">
        <div className="sectionHead center" data-reveal><span className="tag">Cómo funciona</span><h2>{feature.stepsTitle}</h2></div>
        <div className="steps" data-steps>
          <div className="stepsLine"><i/></div>
          {feature.steps.map(([title, body], index) => <article className="step" key={title} data-reveal style={delay(index * 150)}><div className="stepNum">{index + 1}<b>0{index + 1}</b></div><h3>{title}</h3><p>{body}</p></article>)}
        </div>
        <div className="pdInsight" data-reveal><ShieldCheck aria-hidden="true"/><p>{feature.insight}</p></div>
      </div>
    </section>

    <section className="section" style={{ paddingTop: 20 }}>
      <div className="shell faqGrid">
        <div className="sticky" data-reveal><span className="tag">Preguntas frecuentes</span><h2>Lo importante,<br/><em>bien explicado.</em></h2><p className="lede">Algunas dudas sobre {feature.label.toLocaleLowerCase('es-AR')}, antes de empezar.</p></div>
        <div data-reveal style={delay(120)}>{feature.questions.map(([question, answer], index) => <div className={`qa${index === 0 ? ' open' : ''}`} key={question}>
          <button type="button" aria-expanded={index === 0}>{question}<i aria-hidden="true"/></button>
          <div className="ans"><div><p>{answer}</p></div></div>
        </div>)}</div>
      </div>
    </section>

    <section className="section" style={{ paddingTop: 20 }}>
      <div className="shell">
        <div className="sectionHead center" data-reveal><span className="tag">Todo está conectado</span><h2>Seguí explorando <em>Rentia.</em></h2></div>
        <div className="related">{related.map((other, index) => {
          const OtherIcon = other.icon;
          return <Link className="relatedCard" href={other.href} key={other.href + other.label} data-reveal style={delay(index * 120)}><i><OtherIcon aria-hidden="true"/></i><b>{other.label}</b><p>{other.text}</p><span>Explorar función <ArrowRight aria-hidden="true"/></span></Link>;
        })}</div>
      </div>
    </section>

    <section className="shell cta" data-reveal>
      <span className="tag" style={{ position: 'relative' }}>Tu tienda, con más claridad</span>
      <h2>Conocé tus números.<br/><em>Decidí con contexto.</em></h2>
      <p>Conectá Tiendanube, Shopify o Mercado Libre y sumá Meta Ads, Google Ads y TikTok Ads. Paso a paso.</p>
      <Link className="button" href="/registro" data-magnetic>Crear mi cuenta <ArrowRight aria-hidden="true"/></Link>
    </section>
    <SiteFooter/>
  </main>;
}

export const featureSlugs = landingFeatures.map(feature => feature.slug);
