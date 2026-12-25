import Link from 'next/link';
import { LANG_PATH, landingCopy, type Lang } from '../../lib/landing-i18n';
import { LEGAL } from '../../lib/legal';

export default function SiteFooter({ lang = 'es' }: { lang?: Lang }) {
  const t = landingCopy[lang].footer;
  const home = lang === 'es' ? '/' : LANG_PATH[lang];
  // Las etiquetas legales van en español (lo pide la norma argentina); en /en y /pt se suma la traducción.
  const also = (text: string) => lang === 'es' ? '' : ` (${text})`;
  return <footer>
    <div className="shell footIn">
      <div className="footBrand"><Link className="brand" href={home} style={{ fontSize: 17 }}><img src="/favicon.svg" alt="" style={{ width: 24, height: 24 }}/>Rentia</Link><span>{t.rights}</span></div>
      <nav aria-label="Pie de página"><Link href="/ingresar">{t.login}</Link><Link href={lang === 'es' ? '/producto' : `${home}#tour`}>{t.product}</Link><Link href="/blog">{t.blog}</Link><Link href={`${home}#privacidad`}>{t.privacyAccess}</Link><Link href={`${home}#faq`}>{t.faq}</Link><Link href="/terminos">{t.terms}</Link><Link href="/privacidad">{t.privacy}</Link></nav>
    </div>
    <div className="shell footLegal"><nav aria-label="Información legal"><Link href="/arrepentimiento">Botón de arrepentimiento{also(t.withdraw)}</Link><Link href="/baja">Botón de baja{also(t.cancel)}</Link><a href="https://www.argentina.gob.ar/produccion/defensadelconsumidor/formulario" target="_blank" rel="noopener noreferrer">Defensa de las y los consumidores. Para reclamos ingrese aquí{also(t.consumer)}</a></nav><span>{LEGAL.company} · CUIT {LEGAL.taxId}</span></div>
  </footer>;
}
