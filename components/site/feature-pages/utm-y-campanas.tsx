// Página "UTMs y campañas" con la plantilla nueva. Los números son ilustrativos; lo que dice de
// Rentia está revisado contra el panel: la revisión es de los anuncios activos de Meta (solo lectura)
// y la confirmación de ventas por anuncio usa las órdenes de Tiendanube con utm_content.
import type { ReactNode } from 'react';
import UtmDemo from './utm-y-campanas-screen';
import type { FeaturePageData } from './types';

export const utmYCampanasPage: FeaturePageData = {
  slug: 'utm-y-campanas',
  title: 'UTMs y nombres de campañas para medir cada anuncio',
  description: 'Parámetros de URL listos para pegar en Meta, links con UTMs para otros canales, una regla para nombrar campañas y la revisión de tus anuncios activos que no tienen UTMs.',
  tag: 'UTMS Y CAMPAÑAS',
  heading: ['Que cada venta', 'diga de qué anuncio vino.'],
  lead: 'Rentia te da los parámetros listos para pegar en tus anuncios de Meta, te propone una regla para nombrar campañas y revisa tus anuncios activos para avisarte cuáles no tienen UTMs. No toca nada: vos pegás, Meta completa el resto.',
  worksWith: ['meta', 'tiendanube'],
  screen: <UtmDemo/>,
  vs: {
    title: 'Lo que cambia cuando tus anuncios tienen UTMs',
    today: ['Cada anuncio lleva UTMs distintas, o ninguna.', 'Al duplicar una campaña, la UTM vieja queda escrita a mano.', 'Cada uno nombra las campañas como quiere y después nadie las encuentra.', 'Ventas que trajo un anuncio aparecen como "directas" y la campaña parece peor de lo que es.'],
    rentia: ['Un solo texto para todos tus anuncios de Meta, que se completa solo.', 'Rentia te avisa si una UTM no coincide con la campaña real.', 'Una regla de nombres y la lista de campañas que no la siguen.', 'Tus anuncios activos revisados: ves cuáles no tienen UTMs y qué les falta.'],
  },
  features: [
    {
      title: 'Pegás una vez y sirve siempre.',
      text: 'Es un solo texto para todos tus anuncios. Meta reemplaza lo que va entre llaves por el nombre real de la campaña, del conjunto y del anuncio, así que sigue funcionando cuando duplicás o renombrás.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Parámetros de URL</b><span>Meta Ads</span></div>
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
    {
      title: 'Ventas confirmadas por tu tienda.',
      text: 'Cuando la visita llega a tu tienda de Tiendanube con utm_content igual al nombre del anuncio (es lo que arman los parámetros de Rentia), en Creativos ves cuántas ventas confirma tu tienda al lado de las compras que reporta Meta.',
      visual: <div className="pnCard"><div className="pnCardHead"><b>Creativos · noviembre</b><span>Meta Ads</span></div>
        <div className="utConf head"><span>Anuncio</span><span>Según Meta</span><span>Tu tienda</span></div>
        {([['Video unboxing sérum', 14, 11], ['Reel antes y después', 9, 8], ['Carrusel kit noche', 6, 4]] as const).map(([name, meta, store]) => <div key={name} className="utConf"><span>{name}</span><b>{meta}</b><b>{store}</b></div>)}
      </div>,
    },
  ],
  faq: [
    ['¿Viene incluido en mi plan?', 'Sí. UTMs y campañas está en todos los planes, también en el Gratis. Los planes cambian según la cantidad de órdenes y de personas del equipo, no por funciones.'],
    ['¿Qué tengo que configurar?', 'Conectar Meta Ads y elegir tu cuenta publicitaria: Rentia solo lee tus anuncios. Después copiás los parámetros y los pegás en cada anuncio, en Seguimiento → Parámetros de URL. La regla de nombres es opcional.'],
    ['¿Rentia cambia mis anuncios?', 'No. Solo lee tus anuncios activos para revisarlos. Los parámetros y los nombres los pegás vos en Meta.'],
    ['¿Revisa todos mis anuncios?', 'Revisa los anuncios activos de la cuenta publicitaria de Meta que elegiste en Rentia. Los pausados o terminados no, porque ya no traen visitas.'],
    ['¿Sirve para Google Ads o TikTok Ads?', 'La revisión de anuncios es solo de Meta Ads. Para otros canales, como la bio de Instagram o de TikTok, WhatsApp, emails o influencers, armás links con UTMs en la misma pantalla.'],
    ['¿Qué pasa con las ventas que ya entraron?', 'Rentia mira con qué UTMs entró cada venta pagada de Tiendanube. Una venta que entró sin UTMs, o con un utm_content que no es el nombre del anuncio, no se puede asignar a un anuncio después: por eso conviene pegar los parámetros cuanto antes.'],
  ],
  more: ['creativos', 'publicidad', 'simulador-de-lanzamiento'],
  close: { title: 'Ordená tus campañas en una tarde.', text: 'Conectá Meta Ads, copiá los parámetros y en minutos sabés qué anuncios no se están midiendo.' },
};

export const utmYCampanasMini: { label: string; visual: ReactNode } = {
  label: 'UTMs',
  visual: <><div className="pnBig">3 de 10</div><small>anuncios activos sin UTMs completas</small></>,
};
