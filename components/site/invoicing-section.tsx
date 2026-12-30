// Sección de la portada: facturación electrónica con ARCA. Muestra el recorrido de una venta
// (venta → factura en ARCA → PDF → comprador) y tres cosas que la hacen segura.
import Link from 'next/link';
import { ArrowRight, Check, CircleAlert, FileCheck2, FileText, Mail, Receipt, ShoppingBag } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { Lang } from '../../lib/landing-i18n';

const COPY = {
  es: {
    tag: 'Facturación electrónica', isNew: 'Nuevo',
    h2a: 'Tu facturación,', h2b: 'en automático.',
    lede: 'Cada venta cobrada se factura en ARCA, con su PDF listo para el comprador. Sin copiar datos a mano.',
    title: 'Factura B y C, con su CAE.', text: 'Rentia factura tus ventas en ARCA a tu nombre, arma el PDF con el código QR y se lo manda al comprador. En Mercado Libre, la sube a la venta. En Shopify, el mail del comprador lo escribís vos.',
    from: 'Con tus ventas de', more: 'Ver cómo funciona',
    sale: 'Venta #1046 · Crema hidratante', voucher: 'Factura B 00005-00000043',
    steps: [['Venta', 'Tiendanube'], ['Factura B', 'en ARCA'], ['PDF', 'con QR'], ['Mail', 'al comprador']],
    cae: 'CAE 76501234567890 · emitida 14:32', done: 'Facturada',
    c1: ['Vos elegís qué se factura.', 'Canal por canal, y desde qué fecha.'], channels: [['Tiendanube', true], ['Shopify', true], ['Mercado Libre', false]], c1note: 'Mercado Libre: ya la factura su facturador',
    c2: ['Nada sale dos veces.', 'Si algo no cierra, no se factura.'], checks: [['Ya tenía factura en Mercado Libre', 'Aparte'], ['El comprador cargó datos de empresa', 'Revisar'], ['Los productos no suman lo cobrado', 'Revisar']],
    c3: ['Las primeras, las aprobás vos.', 'Después, si querés, sale todo solo.'], approve: 'Para aprobar', approveBtn: 'Aprobar 3 y emitir', auto: 'Automático al cobrar', autoNote: 'Se habilita después de 3 facturas',
    foot: 'Para tiendas que venden en Argentina. La habilitamos tienda por tienda. Factura A, próximamente.',
  },
  en: {
    tag: 'E-invoicing', isNew: 'New',
    h2a: 'Your invoicing,', h2b: 'on autopilot.',
    lede: 'Every paid order is invoiced with ARCA (Argentina’s tax agency), with its PDF ready for the buyer. No copying data by hand.',
    title: 'B and C invoices, with their CAE.', text: 'Rentia issues your invoices with ARCA on your behalf, builds the PDF with the QR code and emails it to the buyer. On Mercado Libre, it uploads it to the sale. On Shopify, you type in the buyer’s email.',
    from: 'With your sales from', more: 'See how it works',
    sale: 'Order #1046 · Moisturizer', voucher: 'Invoice B 00005-00000043',
    steps: [['Order', 'Tiendanube'], ['Invoice B', 'with ARCA'], ['PDF', 'with QR'], ['Email', 'to the buyer']],
    cae: 'CAE 76501234567890 · issued 14:32', done: 'Invoiced',
    c1: ['You choose what gets invoiced.', 'Channel by channel, and from which date.'], channels: [['Tiendanube', true], ['Shopify', true], ['Mercado Libre', false]], c1note: 'Mercado Libre: already invoiced by its own tool',
    c2: ['Nothing goes out twice.', 'If something doesn’t add up, it isn’t invoiced.'], checks: [['Already invoiced on Mercado Libre', 'Skipped'], ['Buyer entered company details', 'Review'], ['Products don’t add up to the total', 'Review']],
    c3: ['You approve the first ones.', 'Then, if you want, it runs by itself.'], approve: 'To approve', approveBtn: 'Approve 3 and issue', auto: 'Automatic when paid', autoNote: 'Unlocked after 3 invoices',
    foot: 'For stores selling in Argentina. We enable it store by store. A invoices, coming soon.',
  },
  pt: {
    tag: 'Faturamento eletrônico', isNew: 'Novo',
    h2a: 'Seu faturamento,', h2b: 'no automático.',
    lede: 'Cada venda paga é faturada na ARCA (a receita federal argentina), com o PDF pronto para o comprador. Sem copiar dados à mão.',
    title: 'Notas B e C, com o CAE.', text: 'A Rentia emite suas notas na ARCA em seu nome, monta o PDF com o QR code e envia ao comprador. No Mercado Libre, anexa à venda. Na Shopify, você informa o e-mail do comprador.',
    from: 'Com suas vendas de', more: 'Ver como funciona',
    sale: 'Venda #1046 · Hidratante', voucher: 'Nota B 00005-00000043',
    steps: [['Venda', 'Tiendanube'], ['Nota B', 'na ARCA'], ['PDF', 'com QR'], ['E-mail', 'ao comprador']],
    cae: 'CAE 76501234567890 · emitida 14:32', done: 'Faturada',
    c1: ['Você escolhe o que é faturado.', 'Canal por canal, e a partir de qual data.'], channels: [['Tiendanube', true], ['Shopify', true], ['Mercado Libre', false]], c1note: 'Mercado Libre: já faturado pelo emissor dele',
    c2: ['Nada sai duas vezes.', 'Se algo não fecha, não é faturado.'], checks: [['Já tinha nota no Mercado Libre', 'Fora'], ['O comprador informou dados de empresa', 'Revisar'], ['Os produtos não somam o total', 'Revisar']],
    c3: ['As primeiras, você aprova.', 'Depois, se quiser, sai tudo sozinho.'], approve: 'Para aprovar', approveBtn: 'Aprovar 3 e emitir', auto: 'Automático ao receber', autoNote: 'Liberado após 3 notas',
    foot: 'Para lojas que vendem na Argentina. Liberamos loja por loja. Nota A, em breve.',
  },
} as const;

const LOGOS = [['/brands/tiendanube-icon.png', 'Tiendanube'], ['/brands/shopify.svg', 'Shopify'], ['/brands/mercado-libre-icon.png', 'Mercado Libre']] as const;
const STEP_ICONS = [ShoppingBag, Receipt, FileText, Mail];

export default function InvoicingSection({ lang }: { lang: Lang }) {
  const c = COPY[lang] ?? COPY.es;
  return <section className="section ivSection" id="facturacion">
    <div className="shell">
      <div className="sectionHead center" data-reveal><span className="tag">{c.tag} <b className="ivNew">{c.isNew}</b></span><h2>{c.h2a}<br/><em>{c.h2b}</em></h2><p className="lede">{c.lede}</p></div>

      <div className="ivTop" data-reveal>
        <div className="ivCopy">
          <h3>{c.title}</h3>
          <p>{c.text}</p>
          <div className="ivFrom"><span>{c.from}</span>{LOGOS.map(([src, alt]) => <img key={alt} src={src} alt={alt}/>)}</div>
          {lang === 'es' && <Link className="ivMore" href="/producto/facturacion-arca">{c.more} <ArrowRight aria-hidden="true"/></Link>}
        </div>
        <article className="ivFlow" aria-label={c.voucher}>
          <div className="ivFlowHead"><span>{c.sale}</span><b className="ivBadge"><Check aria-hidden="true"/>{c.done}</b></div>
          <div className="ivAmount"><b>$ 49.800</b><small>{c.voucher}</small></div>
          <ol className="ivSteps">{c.steps.map(([title, sub], index) => {
            const Icon = STEP_ICONS[index];
            return <li key={title} style={{ '--i': index } as CSSProperties}><span><Icon aria-hidden="true"/></span><b>{title}</b><small>{sub}</small></li>;
          })}</ol>
          <div className="ivFlowFoot"><FileCheck2 aria-hidden="true"/>{c.cae}</div>
        </article>
      </div>

      <div className="ivCards" data-reveal>
        <article className="ivCard">
          <h3>{c.c1[0]}</h3><p>{c.c1[1]}</p>
          <div className="ivPanel">{c.channels.map(([name, on]) => <div className="ivToggleRow" key={name}><span>{name}</span><i className={`ivToggle${on ? ' on' : ''}`} aria-hidden="true"/></div>)}
            <small className="ivPanelNote">{c.c1note}</small></div>
        </article>
        <article className="ivCard">
          <h3>{c.c2[0]}</h3><p>{c.c2[1]}</p>
          <div className="ivPanel">{c.checks.map(([text, state], index) => <div className="ivCheckRow" key={text}><CircleAlert aria-hidden="true" className={index === 0 ? 'off' : 'warn'}/><span>{text}</span><b className={index === 0 ? 'off' : 'warn'}>{state}</b></div>)}</div>
        </article>
        <article className="ivCard">
          <h3>{c.c3[0]}</h3><p>{c.c3[1]}</p>
          <div className="ivPanel">
            <div className="ivApprove"><span>{c.approve}</span><b>3</b></div>
            <div className="ivApproveBtn"><Check aria-hidden="true"/>{c.approveBtn}</div>
            <div className="ivToggleRow ivAuto"><span>{c.auto}<small>{c.autoNote}</small></span><i className="ivToggle" aria-hidden="true"/></div>
          </div>
        </article>
      </div>
      <p className="ivFoot" data-reveal>{c.foot}</p>
    </div>
  </section>;
}
