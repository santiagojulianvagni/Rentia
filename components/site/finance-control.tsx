'use client';

// Sección "centro de control" de la portada: estado de resultados, una venta desglosada, la plata por
// cobrar, una importación y la plata disponible. Las tres primeras usan las mismas órdenes, costos y
// publicidad que el panel de ejemplo (lib/panel-demo-data), así los números coinciden con la demo.
// Se arma en el navegador porque depende del día de hoy.
import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, CircleDollarSign, Landmark, ReceiptText, Ship, Wallet } from 'lucide-react';
import { demoFinance, demoIncomeMonth, lastClosedMonth, argentinaToday } from '../../lib/panel-demo-data';
import { LANG_LOCALE, type Lang } from '../../lib/landing-i18n';

const COPY = {
  es: {
    tag: 'Centro de control', h2a: 'El centro de control', h2b: 'financiero de tu tienda.',
    lede: 'Cuánto ganás de verdad, cuánta plata tenés y cuánta te va a entrar. Con todos tus costos.',
    income: 'Estado de resultados', concept: 'Concepto', share: '% de facturación', amount: 'Monto',
    rows: { revenue: 'Facturación', productCost: 'Costo de productos', ads: 'Publicidad', shipping: 'Envíos', commissions: 'Comisiones', taxes: 'Impuestos', additional: 'Empaque y otros', fixed: 'Costos fijos' },
    net: 'Resultado neto',
    sale: 'Venta', paid: 'Pagada', date: 'Fecha', payment: 'Pago', paymentValue: 'Pago Nube', today: 'Hoy', unit: (n: number) => n === 1 ? '1 unidad' : `${n} unidades`,
    saleRows: { total: 'Facturación de la venta', productCost: 'Costo de productos', shipping: 'Envío a tu cargo', commission: 'Comisión de Pago Nube', tax: 'Impuestos', additional: 'Empaque' },
    profit: 'Ganancia', margin: (m: string) => `Margen ${m}`,
    receivable: 'Plata por cobrar', next: (amount: string) => `${amount} en 7 días`, tomorrow: 'Mañana', meli: 'Mercado Libre',
    imp: 'Importación', impName: 'Crema hidratante', impMeta: (units: string, date: string) => `${units} u. · llega el ${date}`, unitCost: 'Costo final por unidad', steps: ['Seña · pagada', 'Saldo · pagado', 'Flete', 'Impuestos'],
    cash: 'Plata disponible', cashAccounts: ['Mercado Pago', 'Banco', 'Dólares'],
    note: 'Datos de ejemplo de una tienda de cosmética, calculados igual que en el panel.',
  },
  en: {
    tag: 'Control center', h2a: 'Your store’s financial', h2b: 'control center.',
    lede: 'How much you really make, how much cash you have and how much is coming in. With all your costs.',
    income: 'Income statement', concept: 'Item', share: '% of revenue', amount: 'Amount',
    rows: { revenue: 'Total revenue', productCost: 'Product cost', ads: 'Advertising', shipping: 'Shipping', commissions: 'Fees', taxes: 'Taxes', additional: 'Packaging and other', fixed: 'Fixed costs' },
    net: 'Net result',
    sale: 'Order', paid: 'Paid', date: 'Date', payment: 'Payment', paymentValue: 'Pago Nube', today: 'Today', unit: (n: number) => n === 1 ? '1 unit' : `${n} units`,
    saleRows: { total: 'Order revenue', productCost: 'Product cost', shipping: 'Shipping you pay', commission: 'Pago Nube fee', tax: 'Taxes', additional: 'Packaging' },
    profit: 'Profit', margin: (m: string) => `Margin ${m}`,
    receivable: 'Incoming money', next: (amount: string) => `${amount} in 7 days`, tomorrow: 'Tomorrow', meli: 'Mercado Libre',
    imp: 'Import', impName: 'Moisturizer', impMeta: (units: string, date: string) => `${units} units · arrives ${date}`, unitCost: 'Final cost per unit', steps: ['Deposit · paid', 'Balance · paid', 'Freight', 'Taxes'],
    cash: 'Cash on hand', cashAccounts: ['Mercado Pago', 'Bank', 'Dollars'],
    note: 'Sample data from a cosmetics store, calculated the same way as in the dashboard.',
  },
  pt: {
    tag: 'Central de controle', h2a: 'A central de controle', h2b: 'financeiro da sua loja.',
    lede: 'Quanto você ganha de verdade, quanto dinheiro tem e quanto vai entrar. Com todos os seus custos.',
    income: 'DRE', concept: 'Conceito', share: '% do faturamento', amount: 'Valor',
    rows: { revenue: 'Faturamento total', productCost: 'Custo dos produtos', ads: 'Anúncios', shipping: 'Fretes', commissions: 'Tarifas', taxes: 'Impostos', additional: 'Embalagem e outros', fixed: 'Custos fixos' },
    net: 'Resultado líquido',
    sale: 'Venda', paid: 'Paga', date: 'Data', payment: 'Pagamento', paymentValue: 'Pago Nube', today: 'Hoje', unit: (n: number) => n === 1 ? '1 unidade' : `${n} unidades`,
    saleRows: { total: 'Faturamento da venda', productCost: 'Custo dos produtos', shipping: 'Frete por sua conta', commission: 'Tarifa do Pago Nube', tax: 'Impostos', additional: 'Embalagem' },
    profit: 'Lucro', margin: (m: string) => `Margem ${m}`,
    receivable: 'Dinheiro a receber', next: (amount: string) => `${amount} em 7 dias`, tomorrow: 'Amanhã', meli: 'Mercado Libre',
    imp: 'Importação', impName: 'Creme hidratante', impMeta: (units: string, date: string) => `${units} un. · chega em ${date}`, unitCost: 'Custo final por unidade', steps: ['Sinal · pago', 'Saldo · pago', 'Frete', 'Impostos'],
    cash: 'Dinheiro disponível', cashAccounts: ['Mercado Pago', 'Banco', 'Dólares'],
    note: 'Dados de exemplo de uma loja de cosméticos, calculados igual ao painel.',
  },
};

// Cotización de ejemplo para el botón ARS/USD y para la importación y las cuentas en dólares.
const DEMO_USD = 1185;
// Importación de ejemplo: el costo final por unidad da casi el costo que usa el panel de ejemplo para la crema ($ 8.200).
const IMPORT_STEPS = [5250, 8900, 1780, 4150];
const IMPORT_UNITS = 2900;
const CASH: Array<[number, 'ARS' | 'USD']> = [[7_386_450, 'ARS'], [4_128_900, 'ARS'], [2_350, 'USD']];

type LogoItem = [string, string, string];
const STORES: LogoItem[] = [['/brands/tiendanube-icon.png', 'Tiendanube', '#1e2a6b'], ['/brands/mercado-libre-icon.png', 'Mercado Libre', '#ffe600'], ['/brands/shopify.svg', 'Shopify', '#f7f9fc']];
const ADS: LogoItem[] = [['/brands/meta.png', 'Meta Ads', '#f7f9fc'], ['/brands/google-ads.png', 'Google Ads', '#f7f9fc'], ['/brands/tiktok.png', 'TikTok Ads', '#111']];
const TN: LogoItem = ['/brands/tiendanube-icon.png', 'Pago Nube', '#1e2a6b'];
const ML: LogoItem = ['/brands/mercado-libre-icon.png', 'Mercado Libre', '#ffe600'];
const Logos = ({ items }: { items: LogoItem[] }) => <span className="fcLogos">{items.map(([src, alt, bg]) => <img key={alt} src={src} alt={alt} title={alt} style={{ background: bg }}/>)}</span>;

export default function FinanceControl({ lang = 'es' }: { lang?: Lang }) {
  const c = COPY[lang];
  const locale = LANG_LOCALE[lang];
  // Depende de la fecha de hoy: se calcula recién en el navegador para no desentonar con lo que llega del servidor.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { setNow(new Date()); }, []);
  const months = useMemo(() => now ? [lastClosedMonth(now), argentinaToday(now).slice(0, 7)] : [], [now]);
  const [monthIndex, setMonthIndex] = useState(0);
  const [usd, setUsd] = useState(false);
  const income = useMemo(() => now && months.length ? demoIncomeMonth(months[monthIndex], now) : null, [now, months, monthIndex]);
  const finance = useMemo(() => now ? demoFinance(now) : null, [now]);
  const today = now ? argentinaToday(now) : '';

  const number = (value: number, decimals = 0) => value.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const money = (value: number) => `${value < 0 ? '-' : ''}$\u00a0${number(Math.abs(Math.round(value)))}`;
  const dollars = (value: number, decimals = 0) => `US$\u00a0${number(value, decimals)}`;
  const cost = (value: number) => value ? money(-value) : money(0);
  // El estado de resultados se puede ver en pesos o en dólares, como en el panel.
  const statement = (value: number) => usd ? `${value < 0 ? '-' : ''}${dollars(Math.abs(value) / DEMO_USD)}` : money(value);
  const percent = (value: number) => `${number(value, 1)} %`;
  const shiftDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  const monthName = (month: string) => { const name = new Date(`${month}-15T12:00:00Z`).toLocaleDateString(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('.', '').replace(' de ', ' '); return name.charAt(0).toUpperCase() + name.slice(1); };
  const dayName = (date: string) => {
    const diff = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
    if (diff === 1) return c.tomorrow;
    const label = new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).replace('.', '');
    return label.charAt(0).toUpperCase() + label.slice(1);
  };
  const short = (value: number) => value >= 1e6 ? `$\u00a0${number(value / 1e6, 1)} M` : money(value);

  const m = income?.metrics;
  const rows: Array<[string, number, LogoItem[]?]> = m ? [
    [c.rows.productCost, m.productCost], [c.rows.ads, m.totalAdSpend, ADS], [c.rows.shipping, m.shipping], [c.rows.commissions, m.commissions],
    [c.rows.taxes, m.taxes], [c.rows.additional, m.additional + m.refundLoss], [c.rows.fixed, m.fixedCosts],
  ] : [];
  const sale = finance?.sale;
  const saleRows: Array<[string, number]> = sale ? [[c.saleRows.productCost, sale.productCost], [c.saleRows.shipping, sale.shipping], [c.saleRows.commission, sale.commission], [c.saleRows.tax, sale.tax], [c.saleRows.additional, sale.additional]] : [];
  const incoming = finance ? [...finance.payouts.slice(0, 3).map(item => ({ key: item.date, label: dayName(item.date), logo: TN, amount: item.amount })), { key: 'meli', label: c.meli, logo: ML, amount: finance.meli.amount }] : [];
  const maxIncoming = Math.max(1, ...incoming.map(item => item.amount));
  const totalIncoming = (finance?.payouts.reduce((sum, item) => sum + item.amount, 0) || 0) + (finance?.meli.amount || 0);
  const importTotal = IMPORT_STEPS.reduce((sum, amount) => sum + amount, 0);
  const cashTotal = CASH.reduce((sum, [amount, currency]) => sum + (currency === 'USD' ? amount * DEMO_USD : amount), 0);

  return <section className="section fcSection" id="control" style={{ paddingTop: 40 }}>
    <div className="shell">
      <div className="sectionHead center" data-reveal><span className="tag">{c.tag}</span><h2>{c.h2a}<br/><em>{c.h2b}</em></h2><p className="lede">{c.lede}</p></div>
      <div className="fcGrid" data-reveal>
        <article className="fcCard fcIncome">
          <header className="fcHead">
            <h3><ReceiptText aria-hidden="true"/>{c.income}</h3>
            <div className="fcControls">
              <div className="fcSeg" role="group" aria-label={c.income}>{months.map((month, index) => <button type="button" key={month} className={index === monthIndex ? 'on' : undefined} aria-pressed={index === monthIndex} onClick={() => setMonthIndex(index)}>{index === 0 && <CalendarDays aria-hidden="true"/>}{monthName(month)}{index === 1 && <i className="fcLive" aria-hidden="true"/>}</button>)}</div>
              <div className="fcSeg" role="group" aria-label="ARS / USD"><button type="button" className={usd ? undefined : 'on'} aria-pressed={!usd} onClick={() => setUsd(false)}>ARS</button><button type="button" className={usd ? 'on' : undefined} aria-pressed={usd} onClick={() => setUsd(true)}>USD</button></div>
            </div>
          </header>
          {m ? <div className="fcTable" key={`${months[monthIndex]}-${usd}`}>
            <div className="fcRow fcCap"><span>{c.concept}</span><span>{c.share}</span><span>{c.amount}</span></div>
            <div className="fcRow fcStrong"><span>{c.rows.revenue}<Logos items={STORES}/></span><span>{percent(100)}</span><span>{statement(m.revenue)}</span></div>
            {rows.map(([label, value, logos]) => <div className="fcRow" key={label}><span>{label}{logos && <Logos items={logos}/>}</span><span>{percent(m.revenue ? value / m.revenue * 100 : 0)}</span><span>{value ? statement(-value) : statement(0)}</span></div>)}
            <div className="fcRow fcTotal"><span>{c.net}</span><span>{percent(m.revenue ? m.profit / m.revenue * 100 : 0)}</span><span className={m.profit < 0 ? 'neg' : undefined}>{statement(m.profit)}</span></div>
          </div> : <div className="fcSkeleton"/>}
        </article>

        <article className="fcCard fcSale">
          {sale ? <>
            <header className="fcHead"><h3><img className="fcStore" src="/brands/tiendanube-icon.png" alt="Tiendanube"/>{c.sale} #{sale.number}</h3><span className="fcPill">{c.paid}</span></header>
            <dl className="fcMeta"><dt>{c.date}</dt><dd>{sale.today ? c.today : sale.day.split('-').reverse().slice(0, 2).join('/')}, {sale.clock}</dd><dt>{c.payment}</dt><dd>{c.paymentValue}</dd></dl>
            <div className="fcProduct"><img src="/demo/crema-hidratante.svg" alt=""/><span><b>Crema hidratante</b><small>50 ml · {c.unit(sale.quantity)}</small></span><b>{money(sale.total)}</b></div>
            <div className="fcLines">
              <div className="fcLine fcStrong"><span>{c.saleRows.total}</span><span>{money(sale.total)}</span></div>
              {saleRows.map(([label, value]) => <div className="fcLine" key={label}><span>{label}</span><span>{cost(value)}</span></div>)}
              <div className="fcLine fcTotal"><span>{c.profit} <small>{c.margin(percent(sale.total ? sale.profit / sale.total * 100 : 0))}</small></span><span>{money(sale.profit)}</span></div>
            </div>
          </> : <div className="fcSkeleton"/>}
        </article>

        <article className="fcCard fcImport fcFloat">
          <header className="fcHead"><div><h3><Ship aria-hidden="true"/>{c.imp} · {c.impName}</h3><span className="fcHint">{c.impMeta(number(IMPORT_UNITS), now ? dayName(shiftDays(today, 9)).toLowerCase() : '…')}</span></div>
            <div className="fcUnit"><small>{c.unitCost}</small><b>{dollars(importTotal / IMPORT_UNITS, 2)}</b></div></header>
          <ol className="fcSteps">{IMPORT_STEPS.map((amount, index) => <li key={index} className={index < 2 ? 'done' : index === 2 ? 'next' : undefined}><i aria-hidden="true">{index < 2 && <Check/>}</i><span>{c.steps[index]}</span><b>{dollars(amount)}</b></li>)}</ol>
        </article>

        <article className="fcCard fcIncoming fcFloat">
          {finance ? <>
            <header className="fcHead"><h3><Wallet aria-hidden="true"/>{c.receivable}</h3><span className="fcHint">{c.next(short(totalIncoming))}</span></header>
            <div className="fcBars">{incoming.map(item => <div className={`fcBar${item.key === 'meli' ? ' fcMeli' : ''}`} key={item.key}><span>{item.label}</span><img src={item.logo[0]} alt={item.logo[1]} style={{ background: item.logo[2] }}/><i><b style={{ width: `${item.amount / maxIncoming * 100}%` }}/></i><span>{money(item.amount)}</span></div>)}</div>
          </> : <div className="fcSkeleton"/>}
        </article>

        <article className="fcCard fcCash">
          <small className="fcLabel">{c.cash}</small>
          <strong className="fcBig">{money(cashTotal)}</strong>
          <div className="fcAccounts">{CASH.map(([amount, currency], index) => { const Icon = [Wallet, Landmark, CircleDollarSign][index]; return <div className="fcAccount" key={index}><i aria-hidden="true"><Icon/></i><span>{c.cashAccounts[index]}</span><b>{currency === 'USD' ? dollars(amount) : money(amount)}</b></div>; })}</div>
        </article>
      </div>
      <p className="footnote" data-reveal>{c.note}</p>
    </div>
  </section>;
}
