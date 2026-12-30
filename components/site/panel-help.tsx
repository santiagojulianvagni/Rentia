'use client';

import { useState } from 'react';
import type { Lang, LandingCopy } from '../../lib/landing-i18n';
import './panel-help.css';

// "Tus números, en tu idioma": tarjetas como las del Dashboard con su (?) y la misma explicación que abre en el panel
// (lib/glossary.ts). Siempre hay una abierta; al tocar o pasar por otra, cambia. Los números son de ejemplo.
const SPARKS = ['0,20 10,23 20,15 30,18 40,9 50,14 60,17 76,22', '0,25 12,21 24,22 36,15 48,17 60,9 76,5', '0,22 10,14 20,19 32,9 44,16 56,11 66,13 76,6', '0,9 12,14 24,8 36,16 48,13 60,21 76,24'];
const COLORS = ['#4f8cff', '#21d4c2', '#4f8cff', '#4f8cff'];

export default function PanelHelp({ t, lang }: { t: LandingCopy['glossary']; lang: Lang }) {
  const [active, setActive] = useState(0);
  const dot = (text: string) => lang === 'en' ? text.replace(/[.,]/g, sign => sign === '.' ? ',' : '.') : text;
  return <div className="hp" data-reveal>
    <div className="hpCards">{t.cards.map((card, index) => <button type="button" key={card.term} className={`hpCard${index === active ? ' on' : ''}`} aria-expanded={index === active} aria-controls={`hp-${index}`} onClick={() => setActive(index)} onPointerEnter={event => { if (event.pointerType === 'mouse') setActive(index); }}>
      <span className="hpLabel"><span>{card.term}</span><i aria-hidden="true">?</i></span>
      <b className="mono">{dot(card.value)}</b>
      <span className="hpDelta"><em className={card.tone}>{dot(card.delta)}</em><small>{t.versus}</small></span>
      <svg viewBox="0 0 76 30" aria-hidden="true"><polygon points={`0,30 ${SPARKS[index]} 76,30`} fill={COLORS[index]} fillOpacity=".14"/><polyline points={SPARKS[index]} fill="none" stroke={COLORS[index]} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </button>)}</div>
    <div className="hpTips">{t.cards.map((card, index) => <div key={card.term} id={`hp-${index}`} className={`hpTip${index === active ? ' on' : ''}`} aria-hidden={index !== active}>
      <small>{t.guide}</small><strong>{card.term}</strong><p>{card.meaning}</p><div>{card.example}</div>
    </div>)}</div>
  </div>;
}
