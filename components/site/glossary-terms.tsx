'use client';

import { Fragment, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, Info, ShoppingBag } from 'lucide-react';
import type { Lang, LandingCopy } from '../../lib/landing-i18n';
import './glossary-terms.css';

// "Tus números, en tu idioma": se elige una sigla y se explica con un dibujo. Los tres paneles están
// siempre en la página (uno arriba del otro), así el alto no salta al cambiar.
const usd = (value: number, lang: Lang) => `$${value.toString().replace(/\B(?=(\d{3})+$)/g, lang === 'en' ? ',' : '.')}`;

function RoasVisual({ t, lang }: { t: LandingCopy['glossary']; lang: Lang }) {
  return <div className="gtRoas">
    <div><small>{t.spent}</small><b className="mono">{usd(10000, lang)}</b><span className="gtBlocks spent"><i/></span></div>
    <ArrowRight aria-hidden="true"/>
    <div><small>{t.sold}</small><b className="mono">{usd(30000, lang)}</b><span className="gtBlocks"><i/><i/><i/></span></div>
    <strong className="mono">3x</strong>
  </div>;
}

function SkuVisual({ t }: { t: LandingCopy['glossary'] }) {
  return <div className="gtSku">
    <svg viewBox="0 0 120 112" aria-hidden="true"><path d="M42 8 12 22l-8 28 19 6 4-12v56a6 6 0 0 0 6 6h54a6 6 0 0 0 6-6V44l4 12 19-6-8-28L78 8c-4 9-10 13-18 13S46 17 42 8z" fill="#26313c" stroke="#5b7188" strokeWidth="1.5" strokeLinejoin="round"/><path d="M42 8c4 9 10 13 18 13S74 17 78 8" fill="none" stroke="#7f97ad" strokeWidth="3"/><path d="M27 44v52M93 44v52" stroke="#5b7188" strokeWidth="1.2" opacity=".6"/><path d="M80 22c6 24 5 50 0 84h7a6 6 0 0 0 6-6V44l4 12 19-6-8-28L84 11z" fill="#000" opacity=".2"/></svg>
    <div className="gtCode">{t.sku.map(([code, meaning], index) => <Fragment key={code}>{index > 0 && <em aria-hidden="true">-</em>}<span><b className="mono">{code}</b><small>{meaning}</small></span></Fragment>)}</div>
  </div>;
}

function CpaVisual({ t, lang }: { t: LandingCopy['glossary']; lang: Lang }) {
  return <div className="gtCpa">
    <div><small>{t.spent}</small><b className="mono">{usd(20000, lang)}</b></div>
    <em aria-hidden="true">÷</em>
    <div><small>{t.purchases}</small><span className="gtBags" aria-hidden="true">{Array.from({ length: 10 }, (_, index) => <ShoppingBag key={index}/>)}</span></div>
    <em aria-hidden="true">=</em>
    <div className="gtResult"><b className="mono">{usd(2000, lang)}</b><small>{t.each}</small></div>
  </div>;
}

export default function GlossaryTerms({ t, lang }: { t: LandingCopy['glossary']; lang: Lang }) {
  const [active, setActive] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKey = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (active + step + t.terms.length) % t.terms.length;
    setActive(next);
    tabs.current[next]?.focus();
  };
  const visuals = [<RoasVisual key="roas" t={t} lang={lang}/>, <SkuVisual key="sku" t={t}/>, <CpaVisual key="cpa" t={t} lang={lang}/>];
  return <div className="gt" data-reveal>
    <div className="gtTabs" role="tablist" aria-label={t.tag} onKeyDown={onKey}>{t.terms.map(([term, relation], index) => <button type="button" role="tab" key={term} id={`gt-tab-${index}`} aria-controls={`gt-panel-${index}`} aria-selected={index === active} tabIndex={index === active ? 0 : -1} ref={element => { tabs.current[index] = element; }} onClick={() => setActive(index)}>
      <i aria-hidden="true">?</i><span><b>{term}</b><small>{relation}</small></span>
    </button>)}</div>
    <div className="gtPanels">{t.terms.map(([term, , question, meaning, note], index) => <div className={`gtPanel${index === active ? ' on' : ''}`} role="tabpanel" key={term} id={`gt-panel-${index}`} aria-labelledby={`gt-tab-${index}`} aria-hidden={index !== active}>
      <h3>{question}</h3>
      <div className="gtVisual">{visuals[index]}</div>
      <p>{meaning}</p>
      <p className="gtNote"><Info aria-hidden="true"/>{note}</p>
    </div>)}</div>
  </div>;
}
