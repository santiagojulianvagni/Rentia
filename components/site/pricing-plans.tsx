'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Check } from 'lucide-react';
import { RENTIA_PLANS, annualPrice } from '../../lib/plans';
import { LANG_LOCALE, landingCopy, type Lang } from '../../lib/landing-i18n';

// Planes en tarjetas (estilo de la competencia): mensual/anual arriba, cuatro planes pagos con sus
// límites en recuadros y las conexiones, y abajo lo que incluyen todos, Gratis y Enterprise.
// Mismos planes y precios que la app (lib/plans).
const CARD_PLANS = ['starter', 'growth', 'pro', 'scale'];
const RECOMMENDED = 'growth';

const COPY = {
  es: {
    tags: { starter: 'Para empezar a medir', growth: 'Para decidir todos los días', pro: 'Para varios canales', scale: 'Alto volumen' } as Record<string, string>,
    usdMonth: 'USD por mes', recommended: 'Recomendado', perYear: (total: string, before: string) => `$${total} por año · antes $${before}`, monthlyNote: 'Pago mensual',
    tryPlan: (name: string) => `Probar ${name} 14 días gratis`, orders: 'Ventas por mes', users: 'Personas', history: 'Historial', support: 'Soporte',
    months: (m: number | null) => m === null ? 'Todo' : `${m} meses`, connects: 'Se conecta con',
    allTitle: 'Todos los planes tienen todas las secciones y conexiones.', allSub: 'Cambian las ventas por mes, las personas, el historial, el soporte y las preguntas a Renti.',
    features: ['Ganancia real por venta', 'Costos, envíos e impuestos', 'Publicidad con ROAS real', 'Productos e inventario', 'Estado de resultados', 'Cashflow y Mercado Pago', 'Despachos y carritos', 'Simuladores de precio', 'Renti, tu asistente'],
    freeText: (orders: string) => `Hasta ${orders} ventas por mes, 1 persona y 12 meses de historial. Sin límite de tiempo.`,
    enterpriseText: 'Más de 10.000 ventas por mes, todo tu historial y desde 20 personas. Lo armamos con vos.',
  },
  en: {
    tags: { starter: 'To start measuring', growth: 'For daily decisions', pro: 'For several channels', scale: 'High volume' } as Record<string, string>,
    usdMonth: 'USD per month', recommended: 'Recommended', perYear: (total: string, before: string) => `$${total} per year · was $${before}`, monthlyNote: 'Billed monthly',
    tryPlan: (name: string) => `Try ${name} free for 14 days`, orders: 'Sales per month', users: 'People', history: 'History', support: 'Support',
    months: (m: number | null) => m === null ? 'All' : `${m} months`, connects: 'Connects with',
    allTitle: 'Every plan has every section and connection.', allSub: 'What changes: sales per month, people, history, support and questions to Renti.',
    features: ['Real profit per sale', 'Costs, shipping and taxes', 'Ads with real ROAS', 'Products and inventory', 'Income statement', 'Cash flow and Mercado Pago', 'Shipments and carts', 'Price simulators', 'Renti, your assistant'],
    freeText: (orders: string) => `Up to ${orders} sales per month, 1 person and 12 months of history. No time limit.`,
    enterpriseText: 'More than 10,000 sales per month, your full history and from 20 people. We build it with you.',
  },
  pt: {
    tags: { starter: 'Para começar a medir', growth: 'Para decidir todo dia', pro: 'Para vários canais', scale: 'Alto volume' } as Record<string, string>,
    usdMonth: 'USD por mês', recommended: 'Recomendado', perYear: (total: string, before: string) => `$${total} por ano · antes $${before}`, monthlyNote: 'Cobrança mensal',
    tryPlan: (name: string) => `Testar ${name} 14 dias grátis`, orders: 'Vendas por mês', users: 'Pessoas', history: 'Histórico', support: 'Suporte',
    months: (m: number | null) => m === null ? 'Todo' : `${m} meses`, connects: 'Conecta com',
    allTitle: 'Todos os planos têm todas as seções e conexões.', allSub: 'Mudam as vendas por mês, as pessoas, o histórico, o suporte e as perguntas à Renti.',
    features: ['Lucro real por venda', 'Custos, frete e impostos', 'Anúncios com ROAS real', 'Produtos e estoque', 'DRE', 'Fluxo de caixa e Mercado Pago', 'Despachos e carrinhos', 'Simuladores de preço', 'Renti, sua assistente'],
    freeText: (orders: string) => `Até ${orders} vendas por mês, 1 pessoa e 12 meses de histórico. Sem limite de tempo.`,
    enterpriseText: 'Mais de 10.000 vendas por mês, todo o seu histórico e a partir de 20 pessoas. Montamos com você.',
  },
};

export const LOGOS: Array<[string, string, string]> = [
  ['/brands/tiendanube-icon.png', 'Tiendanube', '#1e2a6b'], ['/brands/shopify.svg', 'Shopify', '#f7f9fc'], ['/brands/mercado-libre-icon.png', 'Mercado Libre', '#ffe600'],
  ['/brands/meta.png', 'Meta Ads', '#f7f9fc'], ['/brands/google-ads.png', 'Google Ads', '#f7f9fc'], ['/brands/tiktok.png', 'TikTok Ads', '#111'],
];

export default function PricingPlans({ lang = 'es' }: { lang?: Lang }) {
  const t = landingCopy[lang].calc;
  const c = COPY[lang];
  const locale = LANG_LOCALE[lang];
  const [annual, setAnnual] = useState(false);
  const money = (value: number) => { const cents = Math.round(value * 100) / 100; return cents.toLocaleString(locale, { minimumFractionDigits: Number.isInteger(cents) ? 0 : 2, maximumFractionDigits: 2 }); };
  const plans = RENTIA_PLANS.filter(plan => CARD_PLANS.includes(plan.id));
  const free = RENTIA_PLANS.find(plan => plan.id === 'free');
  const supportLabel = (level: string) => { const label = t.supportLevels[level] || level; return label.charAt(0).toUpperCase() + label.slice(1); };

  return <div className="pp" data-reveal>
    <div className="ppToggle" role="group" aria-label={t.billing}>
      <button type="button" className={annual ? undefined : 'on'} aria-pressed={!annual} onClick={() => setAnnual(false)}>{t.monthly}</button>
      <button type="button" className={annual ? 'on' : undefined} aria-pressed={annual} onClick={() => setAnnual(true)}>{t.annual} <em>{t.annualBonus}</em></button>
    </div>
    <div className="ppGrid">
      {plans.map(plan => {
        const rec = plan.id === RECOMMENDED;
        const monthly = plan.monthlyPrice || 0;
        const yearly = annualPrice(plan) || 0;
        return <article key={plan.id} className={`ppCard${rec ? ' rec' : ''}`}>
          <div className="ppTop">
            <div className="ppName"><b>{plan.name}</b>{rec && <span>{c.recommended}</span>}</div>
            <p className="ppTag">{c.tags[plan.id]}</p>
            <div className="ppPrice"><b className="mono">${money(annual ? yearly / 12 : monthly)}</b><span>{c.usdMonth}</span></div>
            <p className="ppNote">{annual ? c.perYear(money(yearly), money(monthly * 12)) : c.monthlyNote}</p>
            <Link className="ppCta" href={`/registro?plan=${plan.id}&billing=${annual ? 'annual' : 'monthly'}`}>{c.tryPlan(plan.name)}</Link>
          </div>
          <dl className="ppStats">
            <div><dt>{c.orders}</dt><dd className="mono">{plan.orders?.toLocaleString(locale)}</dd></div>
            <div><dt>{c.users}</dt><dd className="mono">{plan.users}</dd></div>
            <div><dt>{c.history}</dt><dd>{c.months(plan.historyMonths)}</dd></div>
            <div><dt>{c.support}</dt><dd>{supportLabel(plan.support)}</dd></div>
          </dl>
          <div className="ppLogos"><small>{c.connects}</small><div>{LOGOS.map(([src, alt, bg]) => <img key={alt} src={src} alt={alt} title={alt} style={{ background: bg }}/>)}</div></div>
        </article>;
      })}
    </div>
    <div className="ppAll">
      <p><b>{c.allTitle}</b> <span>{c.allSub}</span></p>
      <ul>{c.features.map(feature => <li key={feature}><Check aria-hidden="true"/>{feature}</li>)}</ul>
    </div>
    <div className="ppExtra">
      <div><b>{t.freeName}</b><p>{c.freeText((free?.orders || 100).toLocaleString(locale))}</p><Link href="/registro?plan=free">{t.startFree}</Link></div>
      <div><b>Enterprise</b><p>{c.enterpriseText}</p><a href="mailto:hola@rentiaapp.com?subject=Plan%20Enterprise">{t.contact}</a></div>
    </div>
    <p className="ppUsd">{t.usdNote}</p>
  </div>;
}
