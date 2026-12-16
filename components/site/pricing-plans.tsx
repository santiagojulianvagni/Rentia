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
    tryPlan: (name: string) => `Probar ${name} 14 días gratis`, orders: 'Órdenes por mes', users: 'Usuarios', history: 'Historial', support: 'Soporte',
    months: (m: number | null) => m === null ? 'Todo' : `${m} meses`, connects: 'Se conecta con',
    allTitle: 'Todos los planes incluyen todo Rentia.', allSub: 'Cambia solo cuántas órdenes, usuarios e historial.',
    features: ['Ganancia real por orden', 'Costos, envíos y comisiones', 'Publicidad con ROAS real', 'Productos e inventario', 'Estado de resultados', 'Cashflow y cobros', 'Acciones recomendadas', 'Simuladores de precio', 'Renti, tu asistente'],
    freeText: (orders: string) => `Hasta ${orders} órdenes por mes, 1 usuario y 12 meses de historial. Sin límite de tiempo.`,
    enterpriseText: 'Más de 10.000 órdenes, todo tu historial y desde 20 usuarios. Lo armamos con vos.',
  },
  en: {
    tags: { starter: 'To start measuring', growth: 'For daily decisions', pro: 'For several channels', scale: 'High volume' } as Record<string, string>,
    usdMonth: 'USD per month', recommended: 'Recommended', perYear: (total: string, before: string) => `$${total} per year · was $${before}`, monthlyNote: 'Billed monthly',
    tryPlan: (name: string) => `Try ${name} free for 14 days`, orders: 'Orders per month', users: 'Users', history: 'History', support: 'Support',
    months: (m: number | null) => m === null ? 'All' : `${m} months`, connects: 'Connects with',
    allTitle: 'Every plan includes all of Rentia.', allSub: 'Only orders, users and history change.',
    features: ['Real profit per order', 'Costs, shipping and fees', 'Ads with real ROAS', 'Products and inventory', 'Income statement', 'Cash flow and payouts', 'Recommended actions', 'Price simulators', 'Renti, your assistant'],
    freeText: (orders: string) => `Up to ${orders} orders per month, 1 user and 12 months of history. No time limit.`,
    enterpriseText: 'More than 10,000 orders, your full history and from 20 users. We build it with you.',
  },
  pt: {
    tags: { starter: 'Para começar a medir', growth: 'Para decidir todo dia', pro: 'Para vários canais', scale: 'Alto volume' } as Record<string, string>,
    usdMonth: 'USD por mês', recommended: 'Recomendado', perYear: (total: string, before: string) => `$${total} por ano · antes $${before}`, monthlyNote: 'Cobrança mensal',
    tryPlan: (name: string) => `Testar ${name} 14 dias grátis`, orders: 'Pedidos por mês', users: 'Usuários', history: 'Histórico', support: 'Suporte',
    months: (m: number | null) => m === null ? 'Todo' : `${m} meses`, connects: 'Conecta com',
    allTitle: 'Todos os planos incluem toda a Rentia.', allSub: 'Só mudam pedidos, usuários e histórico.',
    features: ['Lucro real por pedido', 'Custos, frete e tarifas', 'Anúncios com ROAS real', 'Produtos e estoque', 'DRE', 'Fluxo de caixa e recebimentos', 'Ações recomendadas', 'Simuladores de preço', 'Renti, sua assistente'],
    freeText: (orders: string) => `Até ${orders} pedidos por mês, 1 usuário e 12 meses de histórico. Sem limite de tempo.`,
    enterpriseText: 'Mais de 10.000 pedidos, todo o seu histórico e a partir de 20 usuários. Montamos com você.',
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
