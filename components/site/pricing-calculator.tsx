'use client';

import Link from 'next/link';
import { useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { RENTIA_PLANS, annualPrice } from '../../lib/plans';
import { LANG_LOCALE, landingCopy, type Lang } from '../../lib/landing-i18n';
import { LOGOS } from './pricing-plans';

// Textos propios de la versión para celular (logos y lista de todos los planes).
const EXTRA = {
  es: { connects: 'Se conecta con', showAll: 'Ver todos los planes', hideAll: 'Ocultar planes', perMonth: '/mes' },
  en: { connects: 'Connects with', showAll: 'See all plans', hideAll: 'Hide plans', perMonth: '/mo' },
  pt: { connects: 'Conecta com', showAll: 'Ver todos os planos', hideAll: 'Ocultar planos', perMonth: '/mês' },
};

// Monthly orders -> recommended plan. Same plans and prices as the app (lib/plans).
export default function PricingCalculator({ lang = 'es' }: { lang?: Lang }) {
  const t = landingCopy[lang].calc;
  const x = EXTRA[lang];
  const locale = LANG_LOCALE[lang];
  // Con centavos, siempre dos decimales (12,50 y no 12,5); sin centavos, sin decimales.
  const format = (value: number) => { const cents = Math.round(value * 100) / 100; return cents.toLocaleString(locale, { minimumFractionDigits: Number.isInteger(cents) ? 0 : 2, maximumFractionDigits: 2 }); };
  const planName = (item: { id: string; name: string }) => item.id === 'free' ? t.freeName : item.name;
  const ordersLabel = (orders: number | null) => orders === null ? `+${(10000).toLocaleString(locale)}` : orders.toLocaleString(locale);
  const [index, setIndex] = useState(1);
  const [annual, setAnnual] = useState(false);
  const [swap, setSwap] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // Desde la lista: elige el plan y sube a su tarjeta para que se vea el cambio.
  const pickFromList = (next: number) => { choose(next); requestAnimationFrame(() => root.current?.querySelector('.planCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' })); };
  const plan = RENTIA_PLANS[index];
  const choose = (next: number) => { setIndex(next); setSwap(value => value + 1); };

  const yearly = annualPrice(plan);
  // Precio por mes de cualquier plan, según mensual o anual.
  const monthlyOf = (item: typeof plan) => { if (item.monthlyPrice === null) return t.custom; const year = annualPrice(item); return `USD ${format(annual && year !== null ? year / 12 : item.monthlyPrice)}`; };
  const price = plan.monthlyPrice === null ? t.custom : `USD ${format(annual && yearly !== null ? yearly / 12 : plan.monthlyPrice)}`;
  const billed = plan.monthlyPrice === null ? t.customText
    : plan.monthlyPrice === 0 ? t.forever
    : annual && yearly !== null ? t.billedYearly(format(yearly), format(plan.monthlyPrice * 12 - yearly))
    : t.billedMonthly;
  const features = [
    plan.orders === null ? t.moreThan : t.upTo(ordersLabel(plan.orders)),
    plan.users === null ? t.customUsers : t.users(plan.users),
    t.history(plan.historyMonths),
    t.support(t.supportLevels[plan.support] || plan.support),
    t.allFeatures,
  ];

  return <div className="pricing" data-reveal ref={root}>
    <div className="calc">
      <h3>{t.title}</h3>
      <p>{t.text}</p>
      <div className="ordersOut"><b className="mono">{ordersLabel(plan.orders)}</b><span>{t.orders}</span></div>
      <input type="range" min={0} max={RENTIA_PLANS.length - 1} step={1} value={index} aria-label={t.orders} aria-valuetext={`${ordersLabel(plan.orders)} ${t.orders}`}
        onChange={event => choose(Number(event.target.value))} style={{ '--fill': `${index / (RENTIA_PLANS.length - 1) * 100}%` } as CSSProperties}/>
      <div className="ticks">{RENTIA_PLANS.map(item => <span key={item.id}>{ordersLabel(item.orders)}</span>)}</div>
      <div className="billing" role="group" aria-label={t.billing}>
        <button type="button" className={annual ? undefined : 'on'} aria-pressed={!annual} onClick={() => setAnnual(false)}>{t.monthly}</button>
        <button type="button" className={annual ? 'on' : undefined} aria-pressed={annual} onClick={() => setAnnual(true)}>{t.annual} <em>{t.annualBonus}</em></button>
      </div>
      <div className="planStrip">{RENTIA_PLANS.map((item, itemIndex) => <button type="button" key={item.id} className={itemIndex === index ? 'on' : undefined} aria-pressed={itemIndex === index} onClick={() => choose(itemIndex)}><b>{planName(item)}</b>{ordersLabel(item.orders)}</button>)}</div>
    </div>
    <div className={`planCard${swap ? ' swap' : ''}`} key={swap}>
      <small className="rec">{t.recommended}</small>
      <div className="planName">{planName(plan)}</div>
      <p className="planDesc">{t.planDescriptions[plan.id] || plan.description}</p>
      <div className="planPrice"><b className="mono">{price}</b><span>{plan.monthlyPrice ? t.perMonth : ''}</span></div>
      <p className="planBilled">{billed}</p>
      {plan.monthlyPrice ? <p className="planBilled" style={{ fontSize: 12, opacity: .8 }}>{t.usdNote}</p> : null}
      <div className="calcLogos"><small>{x.connects}</small><div>{LOGOS.map(([src, alt, bg]) => <img key={alt} src={src} alt={alt} title={alt} style={{ background: bg }}/>)}</div></div>
      <ul className="planFeats">{features.map(feature => <li key={feature}><Check aria-hidden="true"/>{feature}</li>)}</ul>
      {plan.monthlyPrice === null
        ? <a className="button" href="mailto:hola@rentiaapp.com?subject=Plan%20Enterprise">{t.contact} <ArrowRight aria-hidden="true"/></a>
        : <Link className="button" href={plan.monthlyPrice === 0 ? '/registro?plan=free' : `/registro?plan=${plan.id}&billing=${annual ? 'annual' : 'monthly'}`}>{plan.monthlyPrice === 0 ? t.startFree : t.startTrial} <ArrowRight aria-hidden="true"/></Link>}
    </div>
    <div className="calcAll">
      <button type="button" className="calcAllToggle" aria-expanded={showAll} onClick={() => setShowAll(value => !value)}>{showAll ? x.hideAll : x.showAll}<ChevronDown aria-hidden="true"/></button>
      {showAll && <ul>{RENTIA_PLANS.map((item, itemIndex) => <li key={item.id}><button type="button" className={itemIndex === index ? 'on' : undefined} aria-pressed={itemIndex === index} onClick={() => pickFromList(itemIndex)}><span><b>{planName(item)}</b><small>{item.orders === null ? t.moreThan : t.upTo(ordersLabel(item.orders))}</small></span><em className="mono">{monthlyOf(item)}{item.monthlyPrice ? <small>{x.perMonth}</small> : null}</em></button></li>)}</ul>}
    </div>
  </div>;
}
