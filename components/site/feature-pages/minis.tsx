// Mini pantallas de ejemplo para las tarjetas de "Seguí explorando". Datos ilustrativos.
import type { ReactNode } from 'react';
import { gananciaRealMini } from './ganancia-real';
import { estadoDeResultadosMini } from './estado-de-resultados';
import { flujoDeCajaMini } from './flujo-de-caja';
import { importacionesMini } from './importaciones';
import { facturacionArcaMini } from './facturacion-arca';
import { ventasFueraDeInternetMini } from './ventas-fuera-de-internet';
import { publicidadMini } from './publicidad';
import { creativosMini } from './creativos';
import { utmYCampanasMini } from './utm-y-campanas';
import { simuladorDeLanzamientoMini } from './simulador-de-lanzamiento';
import { inventarioMini } from './inventario';
import { despachosMercadoLibreMini } from './despachos-mercado-libre';
import { simuladorDePrecioMini } from './simulador-de-precio';
import { clientesYRecompraMini } from './clientes-y-recompra';
import { carritosAbandonadosMini } from './carritos-abandonados';
import { eventosEspecialesMini } from './eventos-especiales';
import { resumenSemanalYAlertasMini } from './resumen-semanal-y-alertas';

const Bars = ({ rows }: { rows: [string, number, 'g' | 'a' | 'r', string][] }) => <>{rows.map(([name, width, tone, value]) => <div key={name}><span>{name}</span><i className={tone} style={{ width: `${width}%` }}/><small>{value}</small></div>)}</>;

export const featureMinis: Record<string, { label: string; visual: ReactNode }> = {
  productos: { label: 'Productos', visual: <Bars rows={[['Crema niacinamida', 80, 'g', '53 %'], ['Sérum vitamina C', 72, 'g', '49 %'], ['Protector solar', 24, 'a', '15 %']]}/> },
  'ganancia-real': gananciaRealMini,
  'estado-de-resultados': estadoDeResultadosMini,
  'flujo-de-caja': flujoDeCajaMini,
  'importaciones': importacionesMini,
  'facturacion-arca': facturacionArcaMini,
  'ventas-fuera-de-internet': ventasFueraDeInternetMini,
  'publicidad': publicidadMini,
  'creativos': creativosMini,
  'utm-y-campanas': utmYCampanasMini,
  'simulador-de-lanzamiento': simuladorDeLanzamientoMini,
  'inventario': inventarioMini,
  'despachos-mercado-libre': despachosMercadoLibreMini,
  'simulador-de-precio': simuladorDePrecioMini,
  'clientes-y-recompra': clientesYRecompraMini,
  'carritos-abandonados': carritosAbandonadosMini,
  'eventos-especiales': eventosEspecialesMini,
  'resumen-semanal-y-alertas': resumenSemanalYAlertasMini,
};
