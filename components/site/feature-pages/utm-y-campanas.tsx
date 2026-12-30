// Página "UTMs y campañas" con la plantilla nueva. Los números son ilustrativos; lo que dice de Rentia
// está revisado contra el panel: «Por dónde llegaron» (components/panel/sale-origin.tsx, arrival-*.tsx y
// customer-origin.tsx) y Publicidad → Meta Ads → «Revisar links» (components/panel/utm-tools.tsx).
import type { ReactNode } from 'react';
import UtmDemo from './utm-y-campanas-screen';
import type { FeaturePageData } from './types';

export const utmYCampanasPage: FeaturePageData = {
  slug: 'utm-y-campanas',
  title: 'De qué anuncio vino cada venta de tu tienda',
  description: 'Mirá por dónde llegó cada venta: anuncios de Meta, Google o TikTok, redes, email o WhatsApp. Y cuánta plata te dejó cada campaña y cada anuncio, ya pagados.',
  tag: 'POR DÓNDE LLEGÓ CADA VENTA',
  heading: ['Que cada venta', 'diga de qué anuncio vino.'],
  lead: 'Rentia mira por dónde entró cada venta de tu tienda online y te dice cuánta plata te dejó cada campaña y cada anuncio. Lo cuenta desde tu tienda, no desde lo que dice cada plataforma. Y te arma la marca (se llama UTM) que tiene que llevar cada link.',
  worksWith: ['tiendanube', 'shopify', 'meta', 'google', 'tiktok'],
  screen: <UtmDemo/>,
  vs: {
    title: 'Lo que cambia cuando sabés por dónde llegó cada venta',
    today: ['Le creés a cada plataforma las ventas que se anota sola.', 'Sumás lo que dicen Meta, Google y TikTok y te da más de lo que vendiste.', 'No sabés qué ventas llegaron por Instagram, por un mail o por WhatsApp.', 'Tenés anuncios activos sin marca y no te enterás.'],
    rentia: ['Cada venta de tu tienda cuenta una sola vez, con el lado por el que llegó.', 'Ves cuánto te dejó cada campaña y cada anuncio, ya descontado lo que gastaste.', 'Redes, emails y WhatsApp aparecen con sus ventas y su ganancia.', 'Rentia revisa tus anuncios activos de Meta y te dice a cuáles les falta la marca.'],
  },
  features: [
    {
      title: 'Lo que dice Meta y lo que llegó.',
      text: 'Meta también se anota ventas de gente que vio el anuncio y no lo tocó. Rentia cuenta las que entraron a tu tienda desde un anuncio y te muestra las dos cifras juntas, para que sepas cuánto creerle.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Anuncios de Meta</b><span>ventas de noviembre</span></div>
        {([['Meta se anota', 153, ''], ['Vimos llegar', 128, 'got']] as const).map(([name, value, tone]) => <div key={name} className="utVs"><span>{name}</span><i className={tone} style={{ width: `${value / 153 * 100}%` }}/><b>{value}</b></div>)}
        <p className="utText">Esas 128 ventas te dejaron <b>$&nbsp;1.280.000</b>. Pagados los anuncios ($&nbsp;1.210.000), te quedaron <b>$&nbsp;70.000</b>.</p>
      </div>,
    },
    {
      title: 'Qué lado te trae mejores clientes.',
      text: 'Una venta barata puede traer a alguien que no vuelve. Rentia compara cuánto te dejó cada cliente nuevo de los últimos 12 meses, con todas sus compras, según por dónde llegó la primera vez.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Lo que te deja cada cliente nuevo</b><span>12 meses</span></div>
        {([['Redes y Google sin pagar', 10200, 8600, '18.800'], ['Anuncios de Meta', 10100, 3400, '13.500']] as const).map(([name, first, later, total]) => <div key={name} className="utWorth"><span>{name}<b>$&nbsp;{total}</b></span><div><i style={{ width: `${first / 188}%` }}/><i className="later" style={{ width: `${later / 188}%` }}/></div></div>)}
        <div className="utLegend"><span><i/>Primera compra</span><span><i className="later"/>Compras siguientes</span></div>
        <p className="utText">Cada cliente que llega por redes o Google sin pagar te deja <b>$&nbsp;5.300</b> más.</p>
      </div>,
    },
    {
      title: 'Pegás una vez y sirve siempre.',
      text: 'La marca es un solo texto para todos tus anuncios de Meta. Meta cambia lo que va entre llaves por el nombre real de la campaña, del conjunto y del anuncio, así que sigue sirviendo cuando duplicás o renombrás.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>La marca de Rentia</b><span>Meta Ads</span></div>
        {([['utm_source', '{{site_source_name}}', 'fb o ig, según dónde lo vieron'], ['utm_medium', 'paid_social', 'siempre el mismo'], ['utm_campaign', '{{campaign.name}}', 'el nombre de la campaña'], ['utm_term', '{{adset.name}}', 'el nombre del conjunto'], ['utm_content', '{{ad.name}}', 'el nombre del anuncio'], ['utm_id', '{{campaign.id}}', 'el ID de la campaña (opcional)']] as const).map(([key, value, meaning]) => <div key={key} className="utParam"><small>{key}</small><b>{value}</b><span>{meaning}</span></div>)}
      </div>,
    },
    {
      title: 'Una regla para nombrar campañas.',
      text: 'Elegís las partes del nombre y el separador. Rentia arma el nombre para que lo copies y te marca qué campañas activas no siguen la regla. Si no querés usarla, no la guardás y listo.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Regla de nombres</b><span>Objetivo_Producto_Público_Formato</span></div>
        <div className="utName">Ventas_Sérum vitamina C_Mujeres 25-45_Video</div>
        {([['Ventas_Kit hidratación_Retargeting_Carrusel', true], ['Alcance_Marca_Seguidores_Video', true], ['Hot Sale protector solar', false]] as const).map(([name, ok]) => <div key={name} className="utCamp"><span>{name}</span><i className={`pnState ${ok ? 'g' : 'a'}`}>{ok ? 'Sigue la regla' : 'Fuera de la regla'}</i></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. Está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de ventas por mes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar tu tienda y tus cuentas publicitarias. Después copiás la marca que te da Rentia y la pegás en cada anuncio de Meta, en Seguimiento → Parámetros de URL. Con la marca, cada venta dice de qué campaña y de qué anuncio vino.'],
    ['¿Qué es un UTM?', 'Es un texto que se agrega al final de un link y dice de dónde viene la visita. En Rentia le decimos «la marca». No cambia tu anuncio ni la página que ve la persona.'],
    ['¿Qué ventas cuenta?', 'Las de tu tienda online, en Tiendanube o Shopify. Las de Mercado Libre y las que cargás a mano no entran por un link de tu tienda, así que quedan afuera de esta cuenta.'],
    ['¿Sirve para Google Ads y TikTok Ads?', 'Sí. Rentia también reconoce las ventas que llegaron por un anuncio de Google o de TikTok. La revisión de anuncios sin marca es solo de Meta Ads. Para la bio de Instagram, WhatsApp, emails o influencers armás un link con marca en la misma pantalla.'],
    ['¿Y si un anuncio no tiene la marca?', 'Muchas veces igual sabemos que la venta llegó por un anuncio, pero no por cuál. A esas las repartimos entre tus campañas según lo que se anota la plataforma, y lo ves marcado como «estimado».'],
    ['¿Qué pasa con las ventas que ya entraron?', 'Rentia también mira tus ventas anteriores: si entraron con una marca, dicen por dónde llegaron. A las que entraron sin marca no se la podemos agregar después. Por eso conviene ponerla cuanto antes.'],
    ['¿Rentia cambia mis anuncios?', 'No. Los lee para revisarlos. La marca y los nombres los ponés vos en Meta.'],
  ],
  more: ['creativos', 'publicidad', 'simulador-de-lanzamiento'],
  close: { title: 'Sabé qué anuncio te trae las ventas.', text: 'Conectá tu tienda y tus anuncios, poné la marca y mirá cuánto te deja cada uno.' },
};

export const utmYCampanasMini: { label: string; visual: ReactNode } = {
  label: 'Por dónde llegaron',
  visual: <><div className="pnBig">128 ventas</div><small>llegaron por anuncios de Meta, que se anota 153</small></>,
};
