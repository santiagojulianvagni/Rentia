import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Eye, Gauge, HandCoins, Lock, Mail, Sparkles, UsersRound } from 'lucide-react';
import SiteHeader from '../../components/site/site-header';
import SiteFooter from '../../components/site/site-footer';
import SiteEffects from '../../components/site/site-effects';
import ProductFinder, { type FinderGroup, type FinderItem } from '../../components/site/product-finder';
import { productMenu } from '../../components/site/product-menu';
import { featureMinis } from '../../components/site/feature-pages/minis';
import { findFeaturePage } from '../../components/site/feature-pages/registry';
import type { StoreKey } from '../../lib/product-search';
import { siteOrigin } from '../../lib/site-origin';
import '../landing-v2.css';
import '../feature-page.css';
import './producto.css';

export const metadata: Metadata = { title: 'Todo lo que hace Rentia para tu tienda online — Rentia', description: 'Ganancia real, publicidad, stock, Mercado Libre, facturación en ARCA y más. Buscá lo que querés saber de tu tienda y mirá con qué función de Rentia se responde.', alternates: { canonical: `${siteOrigin()}/producto` } };

const ALL_STORES: StoreKey[] = ['tiendanube', 'shopify', 'mercadolibre'];
const GROUP_TEXT: Record<string, string> = {
  FINANZAS: 'Cuánto te queda, venta por venta y mes por mes.',
  PUBLICIDAD: 'Qué anuncios te dejan plata y cuáles te la sacan.',
  'PRODUCTOS Y OPERACIÓN': 'Qué vender, a qué precio y qué despachar hoy.',
  'CLIENTES E INTELIGENCIA': 'Quién vuelve, qué pasó y qué conviene hacer ahora.',
};
// Otras formas de llamar a cada función, para que el buscador la encuentre.
const KEYWORDS: Record<string, string> = {
  'ganancia-real': 'rentabilidad margen neto costos sube subio aumento excel comision envios envio impuestos pago nube cuotas orden pedido plata gano ganar gana ganando reembolso devolucion',
  'estado-de-resultados': 'balance resultado mensual contador excel pdf gastos fijos sueldos alquiler neto',
  'flujo-de-caja': 'cashflow caja punto de equilibrio plata liquidez cobrar pagos meta objetivo banco vender',
  importaciones: 'importar importado proveedor despachante flete aduana dolares china costo',
  'facturacion-arca': 'factura facturas afip iva comprobante nota de credito monotributo cuit automatica',
  'ventas-fuera-de-internet': 'local showroom mayorista feria whatsapp revendedores excel canales manual',
  publicidad: 'meta facebook instagram google tiktok ads anuncios campana campanas roas inversion gasto product ads escalar perder pierde plata',
  creativos: 'anuncios videos ugc hook rate retencion meta escalar apagar campana perder pierde plata',
  'utm-y-campanas': 'utm links enlaces parametros nombres origen atribucion por donde llegaron llego trajo',
  'simulador-de-lanzamiento': 'simular precio combo kit promo descuento producto nuevo lanzar',
  productos: 'producto margen sku costo rentable variante catalogo',
  inventario: 'stock reponer reposicion faltante quiebre deposito depositos full unidades parado combo combos pack packs pedido proveedor comprar',
  'despachos-mercado-libre': 'ml meli tiendanube shopify atrasada atrasadas plazo paquete enviar envios envio despachar reputacion demora reclamos color etiqueta',
  'simulador-de-precio': 'ml meli precios comision envio gratis cuotas publicacion simular',
  'clientes-y-recompra': 'cliente cuanto vale recurrente ltv valor de vida cac cohortes volver fidelizar',
  'carritos-abandonados': 'carrito whatsapp recuperar abandono checkout mensaje',
  'eventos-especiales': 'hot sale cyber monday black friday promo descuento fecha navidad',
  'resumen-semanal-y-alertas': 'alerta aviso avisos mail email semana lunes notificacion reporte informe',
};
const stores = (slug: string): StoreKey[] => {
  const works = findFeaturePage(slug)?.worksWith ?? [];
  const own = ALL_STORES.filter(store => works.includes(store));
  // Publicidad mide los anuncios de cualquier tienda, aunque su página solo nombre las plataformas de anuncios.
  return slug === 'publicidad' || !own.length ? ALL_STORES : own;
};
const Mini = ({ slug }: { slug: string }) => { const mini = featureMinis[slug]; return mini ? <div className="pnMini"><span className="pfMiniLabel">{mini.label}</span>{mini.visual}</div> : null; };

// Funciones que están en la portada y no tienen página propia, según el grupo en el que van.
const extras: Record<string, FinderItem[]> = { FINANZAS: [
  { href: '/#novedades', label: 'Mercado Pago', text: 'Cuánto cobraste, cuánto te descontaron y qué te entra cada día.', keywords: 'mp cobros cobro comision comisiones liberar libera acreditacion plata entrar retenciones', about: 'Tu ganancia usa la comisión real de cada cobro', stores: ['tiendanube', 'mercadolibre'], icon: <HandCoins aria-hidden="true"/>, isNew: true,
    mini: <div className="pnMini pfTeam"><span className="pfMiniLabel">Mercado Pago</span><p><span>Cobraste</span><b>$&nbsp;1.250.000</b></p><p><span>Te descontaron</span><b>−$&nbsp;71.000</b></p><p><span>Te quedó</span><b>$&nbsp;1.179.000</b></p></div> },
  { href: '/#novedades', label: 'Monotributo', text: 'Cuánto te falta para el tope de tu categoría.', keywords: 'categoria categorias tope recategorizacion recategorizar arca afip cuota monotributista', about: 'Cuándo lo pasarías y qué te toca en la próxima recategorización', stores: ALL_STORES, icon: <Gauge aria-hidden="true"/>, isNew: true,
    mini: <div className="pnMini pfTeam"><span className="pfMiniLabel">Categoría D</span><p><span>Vendido en 12 meses</span><b>$&nbsp;24,1&nbsp;M</b></p><p><span>Tope</span><b>$&nbsp;30,6&nbsp;M</b></p><p><span>Te quedan</span><b>$&nbsp;6,5&nbsp;M</b></p></div> },
], 'CLIENTES E INTELIGENCIA': [
  { href: '/#renti-ia', label: 'Renti con IA', text: 'Preguntale por tu tienda y te contesta con tus números.', keywords: 'inteligencia artificial ia chat asistente preguntar consejo aviso claude chatgpt', about: 'Renti te avisa cada día qué pierde plata y qué conviene empujar', stores: ALL_STORES, icon: <Sparkles aria-hidden="true"/>, isNew: true,
    mini: <div className="pnMini pfChat"><span className="pfMiniLabel">Renti</span><p>¿Cuánto me deja el sérum?</p><p>$&nbsp;12.120 por venta, un margen del 49&nbsp;%.</p></div> },
  { href: '/#equipo', label: 'Equipo con permisos', text: 'Cada persona ve y hace solo lo que le toca.', keywords: 'usuarios personas socio contador empleado empleados deposito acceso accesos permisos invitar invitacion roles', about: 'Sumá a tu socio, tu equipo y tu contador, y mirá Rentia como la ven ellos', stores: ALL_STORES, icon: <UsersRound aria-hidden="true"/>,
    mini: <div className="pnMini pfTeam"><span className="pfMiniLabel">Accesos de Marketing</span><p><span>Publicidad y creativos</span><i className="pnState g">Cambia</i></p><p><span>Productos y stock</span><i className="pnState p">Mira</i></p><p><span>Ganancia y finanzas</span><i className="pnState r">No ve</i></p></div> },
] };

const groups: FinderGroup[] = productMenu.map(column => ({
  title: column.title.charAt(0) + column.title.slice(1).toLowerCase(),
  text: GROUP_TEXT[column.title],
  items: [...column.items.map(({ href, label, text, icon: Icon, isNew }): FinderItem => {
    const slug = href.split('/').pop()!;
    return { href, label, text, isNew, keywords: KEYWORDS[slug] ?? '', about: findFeaturePage(slug)?.description ?? '', stores: stores(slug), icon: <Icon aria-hidden="true"/>, mini: <Mini slug={slug}/> };
  }), ...(extras[column.title] ?? [])],
}));

const visualOf = (slug: string, index: number) => findFeaturePage(slug)?.features?.[index]?.visual;

export default function ProductOverviewPage() {
  return <main className="rl pn pf">
    <SiteEffects/>
    <SiteHeader/>
    <section className="shell pnHero">
      <h1>¿Qué querés saber<br/><em>de tu tienda?</em></h1>
      <p>Elegí una pregunta o buscá una palabra. Te mostramos con qué función de Rentia se responde.</p>
    </section>

    <ProductFinder groups={groups}/>

    <section className="shell pnFeatures pfTrust">
      <h2>Por qué podés confiar en el número</h2>
      <div className="pnFeat">
        <div className="pnFeatText"><h3>Cada costo dice de dónde sale.</h3><p>Ves si lo informó la plataforma, si lo cargaste vos o si es una estimación. Y si falta un dato, la ganancia figura como provisoria hasta que llegue.</p><Link className="pfMore" href="/producto/ganancia-real">Ver Ganancia real <ArrowRight aria-hidden="true"/></Link></div>
        {visualOf('ganancia-real', 0)}
      </div>
      <div className="pnFeat rev">
        <div className="pnFeatText"><h3>Mercado Libre, con sus tarifas de hoy.</h3><p>La comisión y el envío salen de Mercado Libre para el precio que probás, no de una tabla vieja. También ves qué despachar hoy y cuánto margen te queda antes de bajar de color.</p><Link className="pfMore" href="/producto/simulador-de-precio">Ver Simulador de precio <ArrowRight aria-hidden="true"/></Link></div>
        {visualOf('simulador-de-precio', 0)}
      </div>
      <div className="pfRead"><Eye aria-hidden="true"/><div><h3>Tus precios, tu stock y tus campañas no se tocan.</h3><p>Rentia lee tus ventas y tus anuncios para hacer las cuentas. Los cambios en tu tienda los hacés vos.</p></div></div>
    </section>

    <section className="shell pnClose">
      <h2>Miralo con tus propios números</h2>
      <p>Conectás tu tienda y Rentia trae tus ventas. Los primeros 14 días son gratis.</p>
      <div className="pnCtas"><Link className="button" href="/registro">Probar 14 días gratis <ArrowRight aria-hidden="true"/></Link><a className="pnGhost" href="mailto:hola@rentiaapp.com"><Mail aria-hidden="true"/>Escribinos</a></div>
      <small><Lock aria-hidden="true"/>Sin tarjeta</small>
    </section>
    <p className="shell pfExample">Los números de esta página son de ejemplo.</p>
    <SiteFooter/>
  </main>;
}
