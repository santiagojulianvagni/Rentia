import { productosPage } from './productos';
import { gananciaRealPage } from './ganancia-real';
import { estadoDeResultadosPage } from './estado-de-resultados';
import { flujoDeCajaPage } from './flujo-de-caja';
import { importacionesPage } from './importaciones';
import { facturacionArcaPage } from './facturacion-arca';
import { ventasFueraDeInternetPage } from './ventas-fuera-de-internet';
import { publicidadPage } from './publicidad';
import { creativosPage } from './creativos';
import { utmYCampanasPage } from './utm-y-campanas';
import { simuladorDeLanzamientoPage } from './simulador-de-lanzamiento';
import { inventarioPage } from './inventario';
import { despachosMercadoLibrePage } from './despachos-mercado-libre';
import { simuladorDePrecioPage } from './simulador-de-precio';
import { clientesYRecompraPage } from './clientes-y-recompra';
import { carritosAbandonadosPage } from './carritos-abandonados';
import { eventosEspecialesPage } from './eventos-especiales';
import { resumenSemanalYAlertasPage } from './resumen-semanal-y-alertas';
import type { FeaturePageData } from './types';

// Páginas de producto que ya usan la plantilla nueva. Las demás siguen con la anterior hasta pasarlas.
export const featurePages: FeaturePageData[] = [
  productosPage,
  gananciaRealPage,
  estadoDeResultadosPage,
  flujoDeCajaPage,
  importacionesPage,
  facturacionArcaPage,
  ventasFueraDeInternetPage,
  publicidadPage,
  creativosPage,
  utmYCampanasPage,
  simuladorDeLanzamientoPage,
  inventarioPage,
  despachosMercadoLibrePage,
  simuladorDePrecioPage,
  clientesYRecompraPage,
  carritosAbandonadosPage,
  eventosEspecialesPage,
  resumenSemanalYAlertasPage,
];
export const findFeaturePage = (slug: string) => featurePages.find(page => page.slug === slug);
