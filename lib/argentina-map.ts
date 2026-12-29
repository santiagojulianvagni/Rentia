// Mapa: Natural Earth (dominio público), escala 1:10m, simplificado.
// Provincias de Argentina (admin-1) proyectadas en equirectangular con escala horizontal cos(38°S).
// Generado una sola vez a partir de ne_10m_admin_1_states_provinces; no editar los trazados a mano.

export type ArgProvince = {
  id: string;
  iso: string;
  name: string;
  aliases: string[];
  d: string;
  cx: number;
  cy: number;
};

export type ArgCity = {
  name: string;
  province: string;
  lat: number;
  lon: number;
  aliases?: string[];
};

export const ARG_MAP_WIDTH = 400;
export const ARG_MAP_HEIGHT = 831;
export const ARG_MAP_VIEWBOX = '0 0 400 831';

const LON0 = -73.573;
const LAT0 = -21.787;
const SCALE = 24.4735;
const PAD = 8;
const COS_LAT = Math.cos((38 * Math.PI) / 180);

/** Convierte latitud/longitud a coordenadas del viewBox del mapa. */
export function projectArg(lat: number, lon: number): {x: number; y: number} {
  return {x: PAD + (lon - LON0) * COS_LAT * SCALE, y: PAD + (LAT0 - lat) * SCALE};
}

const GEO: Array<Omit<ArgProvince, 'aliases'>> = [
  {id:'buenos-aires',iso:'AR-B',name:'Buenos Aires',cx:262.7,cy:368.1,
   d:'M334 373.9l-.3 4.6-3.9 5.8-3.3 6.1-8.3 10.3-.8 2-.1 3.9-.5 1.1-2.4 2.1-9.1 5.5-17.5 6.5-11 2.2-3.1 1.3-20.6 3.4-2.9-.2-2.5.8-5.5-.5-1.7.7-3-.4-1-.6-2.2.3-4.3-1.4-1.8-2.8-3.9-.5-.4.2.1 2.5.7-.1.3 1.6.9-.2-.2 1.2-.7.5-.7 2 .3 2.2 1.6 1.5-1-.3-.3.3 3.1.7 2.7 2-.6 1.1-2.5-2.4-1.9 0 2.5 2.8 1.9.6-1.1 9.1-1 .9-1.4-.3-1.3-.9.4 1-.6.4-1 4.6.5 1.4-.3 1.9-1.8 1.4-.8 1.5 1.5 3.7 1.7.9.8 1.6.4-.3.3 1.8-.4.2-1.5-.8.3 1.7 2.9-1-.9.8-.5 2.1-1.6 3.1-8 4.2-1-.1-1.1-2.5-5-4.7-5.2-.9.1-150 .2-4.1.7-.8 31.4-.1 14.4-17.1 1-2.8 1.3-.3 1.3.6 2 0 2 1.6 1.8-.5 1.3-3.9 1.2-1.2.1-1.6 1.2-1-.3-1.2 3.4 3.4 3.3 2.4 1.7.7 1.6 2.2 2.6 1.4 2.3-.3 2.5 2 1.6 0 .8-.4.7 1.9.6-.1.7.8 2.5 0 3.6 2.7 1.3.3 2.7 2.4 3.7-1 1 .6.3 3.8-1.5 2.1-1.6-.2-.6.5 2.3 2-1.1 1.7.7 2.1-1.3 1.1-.4 2.1.4 1.4 1.9 1.6.7-1.5 1.8-1.4 3 2.3 3 .9.7.9 1.8.1 2.2 2 4.5 2.5 5.3 5.8 2.3 4.7-4.3 7-.8 3.3.5 3 2.3 4.5 2.7 2.8 3.3 1.6 0 .9 1.6-1 1.7 0-.2-1 .7.3.8 1.9zM228.2 462.9l1.2.1 1.2 1.9-1.5 2.6-1-.1-.1-1.2-.5.3-.9-.3zM233 432.6l.9 1.8-.2.7-.4.1-2.6-1.5-1.4-2.3 3 .7.4.9zM228.9 456.9l1.5.4.5.7-.1 4.1-2.2-3.9zM229.5 429.8l-.6.3 0-.8 1.5.1 1.4 1-.8.4z'},
  {id:'catamarca',iso:'AR-K',name:'Catamarca',cx:129.1,cy:145.4,
   d:'M109 136.7l.6-3.6-5.1-8.5-.5-2.3.4-3.8 3-3 .2-.9-1.7-9.5-1.2-2.2.1-2.3-1.1-2.4 2.2-7.7 13.3 3.1 24.1-.2.7 3.2 1 1.8-.5 3.1-1.5 1.5-3.1.1-1.3 1.1-.3 1.3.3 2.2 3.5 5.8 1.7 4 2.3 3 1-.3 1.1-3.1 1.5-1.8 1.3 0 2 2-.9 1.7-1 5.3.6.7 2 .8 3.2 3.2-.6 5.1-5.1 7.3-.9 2 4.1 1.8 1 6.4 1 1 .5 2.1.6.6 1.2-.4 1.1.7.7 3.1 1.8 2.6 1.4-2.2 2.9-2.4 2.3 1.5 1.2-.4 1.7 9 .1 3.6-.1 1.4-1.9 3 0 1 1.6 1.9 1.2 14 2.9 6.5-1.3.5-.2.8.5 6.1-3.9 4.9-5.1 1.9-6.3-15.6-.5-4.6-.7-1.6-6.4-6.8-4.6-2.8-.4-.8.8-2.1-2.4-2.6-.6-3.2-1.7-2.4-7.6-3.3-1.3.4-1 1.4-1.7.4-10-.4-2.3 1-1.8-3.3-.3-3-3.1.7-1.1-1.2-2.5-.4-1.3-1.7-1.9-.5 0-6.2-1.2-.2-1.3.9-1.6-.5-3.7 1-5.5-.5.3-1.2.8-.7-.3-1.4 1.2-2.1.3-2.3 1.6-1.5.9-2.5.3-2.4 1.1-1.9 1.8-.3 1.4 1.1 1.2.3 1.3-2.1z'},
  {id:'chaco',iso:'AR-H',name:'Chaco',cx:262.6,cy:134.7,
   d:'M301.6 132.8l-2.4 1.3.1.9-.8 2.1-.7-.5-.4 1.8-1 .2-.7.8.1 1 .9 1.2 0 1.7-5.5 4 .1 1.8 1.3 4-.9 6.9-54.9.1 0-45.4-.3-9.9-.6-2-31.7 0 20.5-30.8-.1-6.9 6.1 2.3 2.4 2.5 2.4.6 1.4 1.3 1 2.2 1.5.1.4 1 2.1 2.3 4.6 1.1 1.2 1.4 1.3 4.2.8 0 4.5 4.4 3 2.2 2.8 1.1 1.5 2.6 1.2 1.1.3 1.5.8.5.3 1 1 .3 0 1.2 1.1 2.9.7-.1 2 .9.5.9 2.8 2 .3 1.2 1.6 1.4 1.3 2.1.6.1.2 2.9 4.7 1.3.7 2.9.7.9 1.5.2 2.2-1.2 1.1 1.3 2.7 1.3 1.8 2.4 5.6 4.7 2.1 3.3 1.6.4z'},
  {id:'chubut',iso:'AR-U',name:'Chubut',cx:101.6,cy:550,
   d:'M39.8 507l.8-.8 2.6-1 .2-1.7-.6-.8 128.1 0 1.4.2 1.6 2.9 2.2 1.6 4.1 1 .8.6 2.3-.1.4.5-.9.6-1.8 3 3 .6 2.5-.6 4.1.2 1-1.4-.3-2.5-4.4-.3-.8-.5 3.4-.7 5.6-3.1 2-.1 3.3 5.4.3 7.2-1 3 .2.9-.9 1.2-8.5 2-2.7-2.6.9-3.5-1.8-1.2-.5-1-1.3-.7-4.3 0-2.4 1-1.3 1.6-2.7.8-1.4 2.3.4.9 5 2.1 1.8 1.3 2.7.3 1.4 1 2.2-.7.3.8-2.8 2.1-6.1 2-3.5 2.2-1.7 1.5-.1 2.3-4.6 4.7-1 1.9-.1 1.6.5 1.2-.2 1.3.8 1.6.1 1.6.8.3-.4.3.2 1 1 .2-1 1.2.5 1.3-1.3.4-.5 1.1.1 1 1.7 3.1-2.3 2.3 1 1.4-.7.4-.1-.6-1 .2.3.6-.7.2.8.6-.3.3-1.8-.3 0 .6-3.5 1.7-1 1.6-.1 1.6-.5.2.2 1.5 2.8.7 1 .8-1.6 1 .4.9-.8 0 .4.5-1.6.4-.1.4-1.2-.9-1.2.4-.5-.9-.9.1 0 .8-.9.2-1.6-1.1-3.5-.3-1.6 1.6-1.3-.3-2.8 1.1-.6 1 1.4.5-.4.4-2.2-.7 0 .7.9.2.3 1-2.8 0-5 1-2.6 2.3-3 4.3-2.1 2.1-.5 1.1.4 1.5-.6.4 0 1.3-1.7.9-1.8 2.6.3.7-1 1-78.4 0 .7-.7-.2-.9-.8-1.3-1.8-.8.2-1.5-1-1.2.3-2.4.8-1.2-.4-.5 1-.9 3.6-.4.7-.5-.4-2.2 2.3-.9 1.5-1.8-.1-.8-.9-1.4-2.4-2.1-1.9-3.5-2.2-.1-1.6-1.2-2 .5-2.4-1-1.2-.1-.3-2.9.8-.7 3.7.9 1.8-.9 2.5.6 2.6-.9 2.3 1.2 1.6.1 1.1-1.2.1-2.6.7-1.2 1.3-.5.2-1-1.7-2.5-4.4-.6-7.4 0-.8-.6 0-.5 1.1-1.1-.5-1.1.5-1.5-1-2.4 1.8-1.1 2-3.4-2-2.4.2-1.4-.9.3-.4-.6.3-.8 1.8-1-.1-2-1.6-1.4-1.4-.2.1-1.8-1.7-.5 1-3 2.9-.6.2-2.6-.5-.7-1.8-.7-3.7-.7-1.5-1.5-.3-1.1.7-3.3-.6-7.5 2-1.8-.7-1.2.1-2.1-1.2-1.5 2.3-4 .7.1z'},
  {id:'caba',iso:'AR-C',name:'Ciudad de Buenos Aires',cx:300,cy:322.8,
   d:'M299.2 319.7l1.8 1.2.7.9.6 1.2-.6.8-.7.1-.5.5-.7 1.5-1.9-1.6-.4-1.4.4-2.1z'},
  {id:'cordoba',iso:'AR-X',name:'Córdoba',cx:194.8,cy:235.9,
   d:'M229.5 212.8l-.9 7 5.3 7.1-5.1 21.5-2.2 2.7.4 4.6.6 1.3-.6 4.3 2.7 2.6 1.2 3.5 1.9 1.8.4 2.4.6.7-.6 1.8 1.2.4 1.8 3-.8 5.7-2.7 2-18 31-9.3 0-.7.8-.2 14.4-32.8 0 0-25.4-.9-18.6.8-1.6 1.1-.7-.2-1.2.7-1.6-.1-1.1 2.5-8.1.2-1.7-1-3 .1-2.9-.6-.4-4.6.9-1.1-5-1.3-1.6-6.3-4.1-2.3-.2-.2-19.3 4.7-16.6 2.4-6.8 5.1-1.9 3.7-4.5-.1-7.3 13.4-3.8 4 1.2.4 1.8 1.8 1.5 2.4 1 3.8-.3 2.9.5.1 1.4 1.2.4.2 1 21.1.1.9.7z'},
  {id:'corrientes',iso:'AR-W',name:'Corrientes',cx:315.1,cy:171.8,
   d:'M303.7 141.9l5.7.4 4.8 1.4 3.5 2 3.5-.1 2.9 1.9 2-.1 3.4-1.6 2.5 2.2 3.1-1.5 1.3.2 1.6 2.4 1.2.8.6-.1 1.4-2.5.3-2.2 1.4-.7 1.1-1.2 1-.3 2.6.8-.7.7-.3 2.2 2.7 6.5.7 4.7 2 3.9 2.2 1.9-1.2 1.3-1.7.8.1.7 1.5.8.5.8-.6 1.8-.4.2-.4-1-2.1-.5-1.2.8.1 2.1-2.1.8-.6 2.8-1.2.9-1.6 2.4-1.9.8-.3 2.5-.4.9-1.4.9-.7 2.8-2.3 1-1.3 1.3-1.4 4.1-1.5 1.2-1 2.4-2.8 3-1.1 2.1-1.8 2-2 .3-1.4.9-.7 4-1.6 1.5-1.8 2.5-2.7 1.2.4 1.6-.6 1.8-3.8 3.8-.7 1.6 1.5 4.8-3.4-3.5-1.6-4.5-2-2-1.7-2.7-7.1-1.9-4.8 1.9-2.5-.6-4.5 3.4-2.8-.9-5.3.7-.2-1 1.5-6-1.5-4.9 1.5-5.7.2-5.8 1.4-4.2 2.9-1.6 3.1-2.9.1-2.5 2.1-7.2.4-5.5-.5-2 .1-3.6.5-1.1 2.1-.4 1.1-1 1-3.8.5-4.9-1.3-4-.1-1.8 4.5-3.6 2.8-1.3z'},
  {id:'entre-rios',iso:'AR-E',name:'Entre Ríos',cx:280.7,cy:265.2,
   d:'M304.5 268.9l-.5 2.1.9 7.2.8 1.8-.4 1.9.2 1.7-1.1 1.1-3.5-.4-.9.6.4.4-.4 2.8.4 1.6-1.8 2.7-.9 6.7.2 1.6 1.5 2.8.5 2.9-.2.7-2.8 1-1.7-.4-1.9-2-1.3-.3-3.6-2.7-2.5 0-.7-.8-.6.1-.7-1.9-.8.4-1.6 0-2.5-2-1.6.5-3.3-1.6-1.3-1.9-5.3-3.4-2.5-2.9-4.8-3.8-1.1-1.5-2.4-5.2-.6-4.1-1.1-2.5.7-3 .4-7.3.9-2.2-1.1-2.3 0-1.3.9-1.7.5-3.3 3.3-.5 1.2-.5 3-4.2 1.8-1.5 1.3-2.2.6-2 6.7-10.8 1.1-2.3.7-3.9.2-2.8-.9-3.1 5.3-.7 2.8.9 4.5-3.4 2.5.6 5.6-1.9 1.3.8 5 1.1.6.6 1.1 2.1 2 2 1.6 4.5 3.4 3.5 0 3.9-1.5.3-.5.7 1.1 2.7-1.1 2.7.2 1.8-1.2 1.8-.5 2-1.4 1.1-.2.8 1.7 1.9 0 2.2-1.4 4.1-1.8.6-1 1.4.9 1.3.2 1.8-.8 3.3 1.8 3.1z'},
  {id:'formosa',iso:'AR-P',name:'Formosa',cx:290.7,cy:100.4,
   d:'M224.6 24.8l1.1.3.8 1.3-.2 1.6 1.2.6.1 1.9 2.9 4.4.6 2.3.9 1.3 3.6 3.2.7 1.9 4.2 2.5-.2.8.5.8 3.9 1.8.5 1 3.2 2-.2 1.5 2.2 3.4.6.5.7-.3 1.9 1.4 4 .5.7.4.3.9 3.9 1.1.8.7 3.7.2 2.1-.5 7 5.4 1.2 1.5 2.8 1.6 2.4 3.3 6.5 3.8 3.7 3.3 6.5 1.8 2.7 3.4 2.1-1.2 1.9 1.8 2.4.7.3.8 2.2.2 2.3 2.4 1.6 2.6.6 2.1 1.6 1.7-.4 2.9-.9 1.3-.9-.1-.2.9-1.2.3-.6 1 .6.5-1.5 1.4.4 1.3-1.5 1.1.5.8-1.1 1.4.9.3-.2.8-2.2 1.9-1.9.9-.8 1.8-.5-.5.9 1.5-1.2.7 0 1.6-.9 2.1.6.8-.7 1.8 1.1 1.6-.6.5.3.9-1.1 0-.3 2.7-.7.2 0 1.1-1-.1.2 1.8-.9-.1-.1-.8-1.5-.3-2.2-3.4-5.6-4.7-1.8-2.4-2.7-1.3-1.1-1.3-2.2 1.2-1.5-.2-.7-.9-.7-2.9-4.7-1.3-.2-2.9-.6-.1-1.3-2.1-1.6-1.4-.3-1.2-2.8-2-.5-.9-2-.9-.7.1-1.1-2.9 0-1.2-1-.3-.3-1-.8-.5-.3-1.5-1.2-1.1-1.5-2.6-2.8-1.1-3-2.2-4.5-4.4-.8 0-1.3-4.2-1.2-1.4-4.6-1.1-2.1-2.3-.4-1-1.5-.1-1-2.2-1.4-1.3-2.4-.6-2.4-2.5-6.1-2.3z'},
  {id:'jujuy',iso:'AR-Y',name:'Jujuy',cx:151.8,cy:32.2,
   d:'M129.9 55.6l4.6-17.9-3.5-4.4 1.6-2.7 1.6-1.7-.1-2.8 1.1-.1.8-1 2.9-1.3 1-5 .7-.6 1.1.3.3-.5 4.8-1.6 1.3-1.2 1.7-7.1 2.4 1.1 1 2.1 2.1.7 3.1 3.9 3.8-.5 7.5.3-.9 3.1-.1 2.3-1.8 4.5-.2 2.1 1.5 1.2-.4 2.1 1 5.3 1 1.1 2.4.2.8.8-.5 5.7 1.7 1.2 1.5 4.6 1.6.2.9-.9 1.7-.3 2 1.3 2.3 2.7 1.3-2.6 3.5 0 .5 16.8-2.6 5-2.3.7-.6.9-1.1.3-1.3 1.5-.7 1.7-4.3-3.8-1.4 3.4-.6.1-2.5-1.3-1.9-2.2-2.2 1.1-2.9-1-1-.9-1 .3-1.1-.8-3.2-5.6-.1-2.4-2.8-2.3-1.1.3-.8-1.3.2-.9-.7-1.4.1-1.9.7-1.2 0-4.3-3.5-3-3.3-1.3-.7.5-.6 3.2 1.3 5-.2 7.8-.7 2.4-2.3 2.4-1.9-.1-1.4-.9-1.8-2.4-2-1.2-4-5.3-1.2-.4z'},
  {id:'la-pampa',iso:'AR-L',name:'La Pampa',cx:169.8,cy:389.6,
   d:'M171.5 355.9l.2-24.5 32.8 0-.1 105.8-2.5-.4-3.7-2.6-1.4-1.8-2.4-.9-2-2.2-8.9-3.6-9.6-1.2-2.8 0-4.9.8-3.7-1.5-2.5 1-5.2-1.8-4.9-.7-3.4.5-3.3-.8-.6-2.3-1-1.3-8.2-3.6-1.3-1.7-.7-2.9-2.5.1-1.4.7-3.4.2-.8-.4-2.1-3.5-1.3-1-1.4-.1-.5-1.2.4-2.5 2.4-2.2.2-2-.7-1.6-1.9-1.7-7.7-1.1-.2-31.3-.7-3.6.5-3z'},
  {id:'la-rioja',iso:'AR-F',name:'La Rioja',cx:136.9,cy:199.8,
   d:'M88.1 165.3l2.2-5.3 2.2-1.1 1.1-4.4 5.5.5 3.7-1 1.7.5 1.4-.9 1.3.6-.3 5.8 1.9.5 1.3 1.7 2.5.4 1.1 1.2 3.1-.7.3 3 1.8 3.3 2.3-1 10 .4 1.7-.4 1-1.4 1.3-.4 7.6 3.3 1.3 1.6 1 4 2.5 2.7-.8 1.8.3 1 4.6 2.8 6.4 6.8.7 1.6.5 4.6 6.3 15.6-2.4 6.8-4.7 16.6.2 19.3-2.9.4-2.8-.7-3.1 1.3-3.1.2-3.2-.7-1 .3-2.6-1-1-2.5-1.1-.6-.3-2.8-1.8-.5-2-2.2 0-1.6-1-2.6.8-6.6-1-1.1.6-3.6-2.1-4.3-1.3-.8-1.7-2.8-4.3-4.6-1.3-3.2-2.7-2.4-.9-1.4-1.8-1.1-3.1-4.1-1.5-.8-.5-1-3-3-3.1-1-2.1 0-1.8-1-2.4.7-3.7-.2-.1-2.5.8-1.7.1-2.7.6-.8-1.1-1.9-.1-2 .6-1.7 1-.8.2-1.1-1.2-1.4-.9-2.4-1.6-1.7-1.7-4.5-2.8-2.7-1.6-.2-1-1.2-1.4.3-2.1-.9 2.8-3.3.3-1.7.3-.2z'},
  {id:'mendoza',iso:'AR-M',name:'Mendoza',cx:109,cy:325.4,
   d:'M76.7 289.7l-1.9-3.1.3-1.9-.3-1.3 1.3-1.2.8-2.8-1.7-1.3-1.3-2.1-.5-3.2.2-.8.7-.1-.7-2.6-1.4-1.5-.2-2.2 3.2-.6 2.1.4 6.1-1.1.6-.6.5-2.8 3.1-1.7 3 .1.7-1.4 1.3-1 1 .3 2.1 2.6 2 0 .7 6.4 3.8-.1 4.4-3 1.3-1.5 2.3-.1 2.1-1.3 2.8-.6 3.6 4.2 1.8.3 5.3-.8 1.4 1.1.6 3.3.8.8 1.2 5.4 1.3 2.7-.7 3.8.5 1.7.2 5.9.7 4.9 2.6 4.6 1.7 5.4 1.7 1.5 1.8 4.1-.2 2.9-.8.2-.4.9.2 3.8.6 1.1.8 4.6.9 1 2.8 6.5-.1 1.8.9 3.1-.4 1.8.4.7-.3 6.6-1.7 8.2-.2 4.1-31.4 0-.7.6-.2 2.6.7 3.6.2 31.3-3.5-.4-1.5-2.2-3.3-.6-1.5-1.3-2.5.2-1.9-.4-.7-.5-.8-2.6-1.8-1.3-2.8-.8-4.4.6-3.4-1.5-2.1-2.8.5-1 0-2.3-2.3-1.7-.9-2.2-2.2-2.3-1.8-.7-1.9-5.1-.7-.4-.9.5-.7-1.3.4-3.1-1.4-1.7 1-2-.7-1.9.6-1.4-.7-.2 0-.9 1.2-1.3-1.2-3.8.2-3.7-1.2-3.1.8-.6-.9-1-1.6-.4-.4-1 .7-1.2 3.1-1.1.6-5.2 1.5-3.8-.8-1.3 1.2-1.2.5-2.7 3.1-4.2.2-3 1.3-.5 1.5.4 1.6-1.3-.8-2.3.3-3.8-.2-.6-.8-.1-.1-4.5 1-1.1-.7-1.6.3-2.5.8-.6 1-3.8-.5-2.2-1.1-1-1.3-.1z'},
  {id:'misiones',iso:'AR-N',name:'Misiones',cx:379.8,cy:131.2,
   d:'M373.9 102.6l0-1.9.8-.1.5 1 1.2.3.4 1.6 1-2.6.9 0 1-.7.8 1.1.3-.5 1 0-.5-1.2 1 .1.9-1-.1 1.9.5.6.3-1.1 1.6.6.6 1.9 1.3-.3.3 2.3.9 1.4.1 4.2 1.3 1.6.6 2.4 1.3 2.3-.1 1.8-1 2 .2 3.1-.5.6 0 3.6-.7 1 1 2.4 0 3.1-1 2.2-.5.2-.5 2.9-1.1-.9-.5 1.2-1-.4 0 1-.8-.1-1.7 2.4-1.3-.2-.3-.9-1.1 3.4-1.1 1.2-1.1-.9 0 1-.5.5-.3-1.1-1.1 0-.4.3.3.9-1.8.7-.9-.8-.7 1.5-.5.3-.3-.6-.4 1.2-1.7.3-.6-.9-.7 2.1-1.1.2-.2 2.8-1.4 1.2-1.9-.2 1 1.8-1.3-.2-.4.9-1.1-.6-1.6 1.6-1.1-.1-2.4 4-1.3 0-.9 1.6-1-.7-.3.7-2.2-1.9-1.9-3.6-.5-4.1-3-7.4 0-1.4 1-1.5 1-.1 1.1 1.8 1.9 1 3.2-2.8.4-2-.6-1.9.9-.4.4-1.3 1.4 0 .9-2.9 2.6-1.1 2.7.4.3-2.2 1.2-1.4 1.7-.4 1-2.8.8-.5 1.2.3.5-.5 0-2.9 1.8-2.4.7-4.7.5-1-.5-1.1.4-2.2-.4-2 1.1-.8-.2-1.6.5-1.7-1-3.7z'},
  {id:'neuquen',iso:'AR-Q',name:'Neuquén',cx:84.8,cy:411.7,
   d:'M67.3 359.8l1.3-.8 1.1 1.1.3 1.6-.5 1.6.5 1.5 1.9.2 1.9 5.1 1.8.7 2.2 2.3.9 2.2 2.3 1.7 0 2.3-.5 1 2.1 2.8 3.4 1.5 4.4-.6 2.8.8 1.8 1.3.8 2.6.7.5 1.9.4 2.5-.2 1.5 1.3 3.3.6 1.5 2.2 3.5.4-.1 27 4.7 7.8-2.1.5-1.9-.4-.8.4-1.2-.9-3 2.7-2.5 1.4-1.3 2.1-2.4 1.9-.7 2-1.3.8-1.2 2-3 1-2.4 1.4-2.3 3.2-3 2.6-3.1 0-5.1 3-.9 2.6-.4 3.6-1.3 3-.1 2.4-.7.9-1.2.2-.6 1.8-4.5.7-1.7-1.3-2.8 1.9-2.6-.1-3 1.3-.9 1.5-1.2.6-1 1.5.2.9 1.7 1.5-.2 1.5-2.8 3-1.6.6-1.7-.1-3.8-1.4-6-.5.3-1.8-1.1-2.2-.9-3.1 2-2.6-.2-1.6 1.3-3.3 1.3.1.9-1.9-.1-1.3-1.1.2-1.4-1.7 0-3.3.9-.4 1.6.6.1-2.2 1.2-2.5-1.2-1.5-.6-2.4.1-4.1.6-.3 1.4 1.2 1.9-.4.2-.9-.9-.8 1.5-2.4-.3-1.3 1.3-1.6-.4-7.1.3-2.2.9-1.2 2.6-1.8 1.6-.4 2-1.2 2 0 1.4-1.4-.2-1.2.9-1.4-.3-1.4-2.4-2.5-.9-4.7.3-4-3.4-8.9-.2-1.6 1.3-1.4-.3-1 .5-1.9-1.7-4.2 1.1-1.9.1-2 1-.8-1-1-.3-1.4-1-.8.9.1.5-.6-.6-.7.2-1-.7-1 .8-1.9.1-1.8 1.7 0-.2-3 .5-2 2.1-.3.8-1.8 1.6.8 1.7-.4.2-.9-.4-1.1.4-1.7 2.1-1.7.4-1.3z'},
  {id:'rio-negro',iso:'AR-R',name:'Río Negro',cx:133.6,cy:463,
   d:'M42.8 502.7l-.5-3.3-1.2-2-.2-1.7-1.1-1.5 0-.7 1.4-1.4-.7-1.3.2-1.9-.5-1.7.6-2.9-.3-1.7.7-2.5-.3-1.6 6 .5 5 1.5 2.9-1 2.3-3.6-.7-1.3-1.1-.7-.2-1.1 1-1.3 1.2-.6.9-1.5 3-1.3 2.6.1 2.8-1.9 1.7 1.3 4-.4 1.1-2.1 1.7-.6.3-2.9 1.3-3 .4-3.6.9-2.6 5.1-3 3.1 0 3-2.6 2.3-3.2 2.4-1.4 3-1 1.2-2 1.3-.8.7-2 2.4-1.9 1.3-2.1 2.5-1.4 3-2.7 1.2.9.8-.4 1.9.4 2.1-.5-4.7-7.8.1-27 7.7 1.1 1.9 1.7.7 1.6-.2 2-2.4 2.2-.4 2.5.5 1.2 1.4.1 1.3 1 2.1 3.5.8.4 3.4-.2 1.4-.7 2.5-.1.7 2.9 1.3 1.7 8.2 3.6 1 1.3.6 2.3 3.3.8 3.4-.5 4.9.7 5.2 1.8 2.5-1 3.7 1.5 4.9-.8 2.8 0 9.6 1.2 8.9 3.6 2 2.2 2.4.9 1.4 1.8 3.7 2.6 2.5.4 0 33.9 5.5 1.1 4.7 4.5 1.1 2.5-1.2 1.1-4.5 1.7-13.1.1-1.7-.6-1.9-1.8-1.9-.5 0-1-2.1.2-4.7-2.4-4.4-1.5-5.2-.6.9-.8.2.5 2-.2 0-.7-.9-.4.5-.5-2.3-.8-1.7.4 1.1.2-.2.4.5.6-2-.1-2.1 1.6-1.1 3.4 1.4 8.8.9 2.9 1.3 1.8-.9 3.5.7 3.1-1.4 3.9.4 1.4z'},
  {id:'salta',iso:'AR-A',name:'Salta',cx:164.5,cy:93.7,
   d:'M129.3 58.1l.6-2.5 2.1 2.1 1.2.4 4 5.3 2 1.2 1.8 2.4 1.4.9 1.9.1 2.3-2.4.7-2.4.2-7.8-1.3-5 .6-3.2.5-.5 1.8.6 1.7.7 3.4 2.8.1 4.5-.7 1.2-.1 1.9.7 1.4-.2.9.8 1.3 1.1-.3 2.8 2.3.1 2.4 3.3 5.7 1 .7 1-.3 1 .9 2.9 1 2.2-1.1 1.9 2.2 2.7 1.3 1.8-3.5 4.1 3.9 2.2-3.3 1.1-.3.6-.9 2.3-.7 2.3-3.9.4-1.4-.5-16.1-.8-.5-2.8.1-1.3 2.6-2.3-2.7-2-1.3-1.7.3-.9.9-1.4-.2-1.7-4.6-1.6-1 .5-5.7-.9-1-2.4-.2-.8-.8-1.2-5.4.4-2.3-1.5-1.2.2-2.1 1.8-4.5.1-2.3.9-3.1 3.2 0 3.7 1 1.3.9 2 .1 1.4.8.9 1.6-.6 1.6.9 1-.1 1 .6 1.2 1.4 1.7-.5 2.4 1.9 2.7-.1 1.3.6 1.7 1.5-8.2 1.7-2.5 3-8.3 1.4-2.3 2.3 0 1.4 1.2 2-1.3 16.1.1.4 3.1 3 2.9 0 1.4 1.2.4 4.3 3.7.1 47.2-20.5 30.8-10.1-.2-5.2-1.8-4.5 11-1.2 4.7-5.4-.2-3.4 1.5-5.9-2.5-1.2-2.3-2.5 1-4.3-1.1-1 5.5-6.5-1.1-2-2-1-.1-1.8 1.9-1.1 3.1-.8.4-2.5-3.1-1.7-4-3.1-5-.7-2 .1-2 1.3-1.3 3.3-.2 1.5-1.5.5-3.1-1-1.8-.8-3.3-24 .3-13.3-3.1 2.5-.8-1.5-2.6.1-1.1-.6-1.6-1.5-1-.6-1.4 1.6-5.1.9.7 1-3.2 1.4 0 1.6-2.8 17-8.7z'},
  {id:'san-juan',iso:'AR-J',name:'San Juan',cx:101.5,cy:232.5,
   d:'M77.7 211.3l-.4-.5 1-2.4.2-4.2-.2-2.1-.9-1.3.1-2-1.4-5.4 0-1.6 1.2-1.2-.2-.8 1.5-1.8 2.1-1.1 0-3.8 1.4-3.6-.4-3 1.4-2.4.5-4.2 2.1.9 1.4-.3 1 1.2 1.6.2 3.4 3.4 1.1 3.8 1.6 1.7.9 2.4 1.3 1.7-.3.8-1.5 1.7 0 2.8 1.1 1.9-.7 1.1 0 2.4-.8 1.7 0 2.2.8.6 1.6-.4 1.4.3 2.4-.7 1.8 1 2.1 0 3.1 1 3 3 .5 1 1.5.8 3.1 4.1 1.8 1.1.9 1.4 2.7 2.4 1.3 3.2 4.3 4.6 1.7 2.8 1.3.8 2.1 4.3-.6 3.6 1 1.1-.8 6.6 1 2.6 0 1.6 2 2.2 1.8.5.3 2.8 1.1.6 1 2.5-5 .3-2.3-.9-5 .2-.4.8-.1 9.1-1.9-1.2-4.8.9-1.8-.3-2.1-2-.8-1.7-1.4-.5-2.1.6-1.7 1.2-2.7.2-1.3 1.5-4.4 3-3.8.1-.7-6.4-2.3-.1-1.6-2.3-1-.5-1.5 1-.7 1.4-3-.1-3.1 1.7-.5 2.8-.6.6-6.1 1.1-2.1-.4-3.2.6-1.1-.6-.7-2.8.2-.8-1-2.4 2 .1.8-2.6-1.3-1.4-2.3-.3-.9-1.3-.2-2.1-2-4 .7-5-.3-1.5.7-3.2 1.1-1.9.6.1.2 1 .5.2 1.4-2.6 1.4-.1-1.4-2.4.3-3.4.9-1.8 1.1-5.2 1.4-1.8-.5-1.9.5-.2 2.2 1 1.3-.5 1-1.1.4-2.5 1.1-1.6-.9-1.6z'},
  {id:'san-luis',iso:'AR-D',name:'San Luis',cx:152.3,cy:277.9,
   d:'M171.7 331.4l-.1 24.4-29.6 0 .3-4.1 1.7-8.2.3-6.6-.4-.7.4-1.8-.9-2.8.1-2.1-.5-1.7-3.2-5.8-.8-4.6-.6-1.1-.2-3.8.4-.9.8-.2.2-2.9-1.8-4.1-1.7-1.5-1.7-5.4-2.6-4.6-.7-4.9-.2-5.9-.5-1.7.7-3.8-1.3-2.7-1.2-5.4-.8-.8-.6-2.3.1-10.1.8-1.1 2.1.5 2.7-.3 2.1.8 5-.3 2.6 1 1-.3 3.2.7 3.1-.2 3.1-1.3 2.8.7 4.6-.3 6.9 4.2 1.3 1.6 1.1 5 5.1-.7 0 3.1 1 3-.2 1.7-2.5 8.1.1 1.1-.7 1.6.2 1.2-1.1.7-.8 1.6.9 18.6z'},
  {id:'santa-cruz',iso:'AR-Z',name:'Santa Cruz',cx:83.8,cy:647.5,
   d:'M40 630.8l1-.9-.2-1.4-2.6-1.9 1.8-1.6-1.1-1.2.7-2.3-.3-1 2.2-.6 2.9-2.4.1-.8 0-3-1.4-3.5-.2-3.6-2.9-2.5 2.8-.8 2.3-2.7 78.4 0-.7 4 1.5 5.8 2.3 4.1 1.7 1.4 4 2 1.8 2.7.7.2 4.1 4.4 3 1.1 2.4-.3 5.9 1.2 4.2-.5 1.9.7 2.7 2.6.6 3.4-.5 4.1-2.1 5.7-3.6-.1-1.2 1.2-3.4 1.8-2.3.1 1.7.2 5.4-2.5 2.3 0 1 2.7 1.7.8-.6.6.6.3-1.4.3-.2-.4-1.6-.1-.4 1 .4.2-.1.6-.6.8 1.2.7-.3.9-1-.3-2.6.5-1 1.6-1.5.5-1.6 1.4-.7 1.4.3.8-2.1-.1-.4 1.2-.6.4-2.9.4-4 2.8-.2 1.1-2.3.5-2.4 1.5-1.7 3.6-4 2.1-2.9 2.7-.7 2.2-.7.6.4 1.2-.8.4-.5 1.3-1.1.6.4 1-.9.5.3.5-.6.5-1.1.1 2.1.3.5-.5.7-2.6.5-.5.5.5 0 1.4-.8 1.3-.9 3.9-.7 6-1.9 4.3-4.7 3.2-3.5.9-1.6-.2-3.5-4.3-2.5-4.5-1.7-.7 1.5 1 1.3 2.2.3 1.7-1.8 1-3.9-.1-2.7 1.1 1.9 0 1.4-.7 3.3.3 1.7-.6 1.3 1.2.5 1.5 2.7 1.7-1.7 1.3-8.4 3.2-3.9 5.6-1.4 4.4.3 4-4.1 2.8-1.2 1.6 2.3-1.7 2.4-.9 1.2 5.8 2.7 7 0 1.5-1.6 0-1.4 1-3.2-1.1-1.8 0-4.6 1.6 6-.7 2.9 1-1.2 1.1.4.1 3.2-1.7 1.1.1.7.6 4.9 8.8 6.1 7.4.1.8-1.1 1.2-.5-.2-.2-1.9-7-1.4-3.7-1.6-3.9-1-5.3-.1-9-3.1-37.9-.4-.9-.5.3-1.8-.6-1.3-3.1-2.6-3.1-1.1-.5-2.3-1.9-.6-.4-.5 1.9-1.9.6-4 1.1-1.7-.2-.7-2.1-1.3-.5-1.4 1.3-1.7.9-.1.5-1.7.1-3.1-1.7-2.2.9-2.3-3.9-1.2-2.2 1.6-.8 0-1.8-1.2-2.9 1.2-2.8 2.2-1.7.3-.8-.5-.3-2.6-1.3-2.1-.4-5.5-1.2-2.2-3.6-2.5 0-1.4 1-1.8-1.7-2.2.6-1.8 1.4-1.4 0-.7 5.2-1.9 2.6-3.1 0-2-1.1-2 .4-3.1-1.7-.7.2-1.2 1.3-1.3.5-1.9 1.4-1.6 1.7-1 2.7-.4 3.1-2.8.8-2.4-.7-5.2.7-1.4 2.8-1.3 1.2-1.3 1.1.1.3-.4-.5-1.2.3-1.8-.7-3.5-.8-.3-.6-1.1-1.8-.9-.7-1.5 1.7-4 2.2-3.6.4-2.6-.9-.5.2-.6 1.4-.9 2.2-.2 2.6-2.9.2-2.2z'},
  {id:'santa-fe',iso:'AR-S',name:'Santa Fe',cx:253.2,cy:212.1,
   d:'M277.5 160.1l14.2-.1-1.1 2.4-2.7.8-.5 1.1-.1 3.6.5 2-.4 5.5-2.1 7.2-.1 2.5-3.1 2.9-2.9 1.6-1.4 4.2-.2 5.8-1.5 5.7 1.5 4.9-1.5 6 1.1 4.1-.9 6.7-6.6 11.7-1.2 1.4-.6 2-1.3 2.2-1.8 1.5-3 4.2-1.2.5-3.3.5-.5 3.3-.9 1.7 0 1.3 1.1 2.3-.9 2.2-.4 7.3-.7 3 1.1 2.5.6 4.1 2.4 5.2 1.1 1.5 2 1.3 1.9 2 .3 1.2-1.2 1-.1 1.6-1.2 1.2-.4 2.1-1.4 2.1-1.6.1-1.8-1.5-1.9 0-1.3-.6-1.3.3-1 2.8-14.4 17.1-22.1.1 18-31 .6-.7 1.4-.6 1.1-1.5.5-4.6-1.9-3.3-1.2-.4.6-1.8-.6-.7-.4-2.3-1.9-1.9-1.2-3.5-2.7-2.6.6-4.3-.6-1.3-.4-4.3 2.2-3 5.1-21.5-5.1-6.7-.2-1 8.2-59.1z'},
  {id:'santiago-del-estero',iso:'AR-G',name:'Santiago del Estero',cx:204.4,cy:162.4,
   d:'M204.2 102.8l31.7 0 .6 2 .3 55.3-7.3 52.7-3-8.6-.9-.7-21.1-.1-.2-1-1.2-.4-.1-1.4-2.9-.5-3.8.3-2.4-1-1.8-1.5-.4-1.8-4-1.2-12.1 3.3-2.9-6.5-1.2-14-1.6-1.9 0-1 1.9-3 .1-1.4-.1-3.6-1.7-9 1.8-.4.8-2.5.6-.3-1.3-4.3.2-.7 1.2-.4.5-1-1.8-1.1 3.6-4 2-6.4.9-1.4 1-4.5 1-.3.8-2.8 1.6 0-.5-5.9.8-2.9.1-3.2 1-3.9 4.5-11 5.2 1.8z'},
  {id:'tierra-del-fuego',iso:'AR-V',name:'Tierra del Fuego',cx:116.6,cy:804.4,
   d:'M103.1 815.5l.3-52.4 3.8 4.7 2.3 1.9 1.6 4.7-.1.4-.2-.3-.7-2.2-1.4 0-3.3 2.5-.6 1.2.1 1.7 1.9 1.5 3 .5 2-.1 1.5.7.7 1.3.6 3.1 1.2 1.9 5.4 4.3-.1.7.9-.1 2 .9-.6.8.3.9 8.3 5.3 7.3 3.1 5.4 5.3 12.4 4.4 2.8.4 7.5-.9 3.2.5-1 1.1-.6 1.3.3.5-.8.6.1.8-1.2.7-1 1.8-.6 0-.2-.8-1.2-.2-.7 1.2-2.2 0-1.1.9-.8-.5-.1-1-4.8-.2-.4.3.7.7-.8.8-2.4.5-3.9 0-1 .3 0 .8-1.5.3-3.5-.5-3.3-2.2-4.4-.9-17.4-1-7.1-1.7-.6 1.2-3.7.2zM194.8 814.2l1.2-.3.2.3-1.1 1.3-1.8.8-.5-.1.5-.9-.3-.4-5.1 2-.5-.3.4-1.2-1.2 0-2.6 1.6-1 .1.3-.5-.5 0-2.2 1.9-1.3-.1.4-.8-1.7-.9 1.4-1.5 1.6.7 1.5-.4.4-.3-1.3-1.2.6-.1.8.8 1.8-.1.4 1 .4-2 2.7.5.7.5.6-.7.6.3.6-.3.5.8 3-.8zM102.9 818.1l.2-2.2 1.4 2z'},
  {id:'tucuman',iso:'AR-T',name:'Tucumán',cx:168.4,cy:128.3,
   d:'M160.6 112.9l4.2 1.1 2.5-1 1.2 2.3 5.9 2.5 3.4-1.5 5.4.2.1 2.4-.8 3.1.5 5.7-1.6 0-.8 2.8-1 .3-1 4.5-.9 1.4-2 6.4-3.6 4 1.8 1.1-.5 1-1.2.4-.2.7 1.3 4.3-.6.3-1.1 2.7-2.7.6-2.3-1.5-2.9 2.4-1.1 2.3-2.1-2.7-.7-3.1-1.1-.7-1.2.4-.6-.6-.5-2.1-1-1-1-6.4-4.1-1.8.9-2 5.1-7.3.6-4.6-.4-1.3-3-2.6-1.8-.6-.6-.7 1-5.3.9-1.7 6.6 1 .6-5.1z'}
];

const ALIASES: Record<string, string[]> = {
  'caba': ['CABA', 'C.A.B.A.', 'Capital Federal', 'Capital', 'Cap. Fed.', 'Cap Fed', 'Ciudad Autónoma de Buenos Aires', 'Ciudad Autonoma de Bs As', 'Ciudad de Bs As', 'Ciudad de Buenos Aires', 'Buenos Aires (Ciudad)', 'Buenos Aires Ciudad', 'Buenos Aires City', 'Autonomous City of Buenos Aires', 'Distrito Federal', 'AR-C', 'C'],
  'buenos-aires': ['Provincia de Buenos Aires', 'Pcia. de Buenos Aires', 'Pcia de Bs As', 'Prov. de Buenos Aires', 'Bs As', 'Bs. As.', 'BsAs', 'Bs.As.', 'Buenos Aires Province', 'Gran Buenos Aires', 'GBA', 'Conurbano', 'Conurbano Bonaerense', 'AR-B', 'B'],
  'catamarca': ['Catamarca', 'AR-K', 'K'],
  'chaco': ['Chaco', 'El Chaco', 'AR-H', 'H'],
  'chubut': ['Chubut', 'AR-U', 'U'],
  'cordoba': ['Cordoba', 'Córdova', 'Cba', 'Cba.', 'AR-X', 'X'],
  'corrientes': ['Corrientes', 'Ctes', 'AR-W', 'W'],
  'entre-rios': ['Entre Rios', 'E. Ríos', 'Entrerríos', 'AR-E', 'E'],
  'formosa': ['Formosa', 'AR-P', 'P'],
  'jujuy': ['Jujuy', 'AR-Y', 'Y'],
  'la-pampa': ['La Pampa', 'Pampa', 'AR-L', 'L'],
  'la-rioja': ['La Rioja', 'Rioja', 'AR-F', 'F'],
  'mendoza': ['Mendoza', 'Mza', 'AR-M', 'M'],
  'misiones': ['Misiones', 'AR-N', 'N'],
  'neuquen': ['Neuquen', 'Nqn', 'AR-Q', 'Q'],
  'rio-negro': ['Rio Negro', 'AR-R', 'R'],
  'salta': ['Salta', 'AR-A', 'A'],
  'san-juan': ['San Juan', 'AR-J', 'J'],
  'san-luis': ['San Luis', 'AR-D', 'D'],
  'santa-cruz': ['Santa Cruz', 'AR-Z', 'Z'],
  'santa-fe': ['Santa Fe', 'Santa Fé', 'Sta Fe', 'Sta. Fe', 'AR-S', 'S'],
  'santiago-del-estero': ['Santiago del Estero', 'Sgo del Estero', 'Sgo. del Estero', 'Stgo del Estero', 'Santiago', 'AR-G', 'G'],
  'tierra-del-fuego': ['Tierra del Fuego', 'Tierra del Fuego, Antártida e Islas del Atlántico Sur', 'Tierra del Fuego Antartida e Islas del Atlantico Sur', 'TDF', 'T.D.F.', 'AR-V', 'V'],
  'tucuman': ['Tucuman', 'Tuc', 'AR-T', 'T'],
};

export const ARG_PROVINCES: ArgProvince[] = GEO.map((p) => ({...p, aliases: ALIASES[p.id] ?? []}));

const caba = GEO.find((p) => p.id === 'caba')!;
/** La Ciudad mide pocas unidades en el mapa: dibujar además un círculo de radio mínimo para que se pueda tocar. */
export const ARG_CABA_INSET = {id: 'caba', cx: caba.cx, cy: caba.cy, r: 6};

export function normalize(text: string): string {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const PROVINCE_INDEX = new Map<string, string>();
for (const p of ARG_PROVINCES) {
  for (const label of [p.name, p.id, ...p.aliases]) {
    const key = normalize(label);
    if (key && !PROVINCE_INDEX.has(key)) PROVINCE_INDEX.set(key, p.id);
  }
}
const AMBIGUOUS = new Set(['capital', 'santiago', 'pampa', 'rioja', 'distrito federal']);
// Para buscar dentro de textos más largos ("Rosario, Santa Fe, Argentina"): solo nombres de 3+ letras, del más largo al más corto.
const PROVINCE_PHRASES = [...PROVINCE_INDEX.entries()]
  .filter(([key]) => key.length >= 4 && !/^ar /.test(key) && !AMBIGUOUS.has(key))
  .sort((a, b) => b[0].length - a[0].length);

const PROVINCE_PREFIX = /^(provincia|pcia|prov|pvcia|province)( de| del| of)? /;
const PROVINCE_SUFFIX = / (provincia|province|capital|argentina|rep argentina|republica argentina)$/;

/** Devuelve el id de la provincia (por ejemplo "cordoba") o null si no se reconoce. */
export function matchProvince(text: string): string | null {
  let key = normalize(text);
  if (!key) return null;
  const direct = PROVINCE_INDEX.get(key);
  if (direct) return direct;
  for (let i = 0; i < 3; i++) {
    const next = key.replace(PROVINCE_PREFIX, '').replace(PROVINCE_SUFFIX, '').trim();
    if (next === key) break;
    key = next;
    const hit = PROVINCE_INDEX.get(key);
    if (hit) return hit;
  }
  const padded = ` ${key} `;
  for (const [phrase, id] of PROVINCE_PHRASES) {
    if (padded.includes(` ${phrase} `)) return id;
  }
  return null;
}

// Ciudades y localidades más pobladas (coordenadas aproximadas del centro).
// Ante nombres repetidos sin provincia se devuelve la primera de la lista.
export const ARG_CITIES: ArgCity[] = [
  {name: 'Ciudad de Buenos Aires', province: 'caba', lat: -34.6037, lon: -58.3816, aliases: ['Buenos Aires', 'CABA', 'Capital Federal', 'Ciudad Autónoma de Buenos Aires', 'Palermo', 'Belgrano', 'Caballito', 'Recoleta', 'Flores', 'Almagro', 'Villa Urquiza', 'Núñez', 'Villa Devoto', 'Balvanera', 'San Telmo', 'Barracas', 'Mataderos', 'Liniers', 'Villa Crespo', 'Colegiales', 'Saavedra', 'Puerto Madero', 'Microcentro']},
  {name: 'Córdoba', province: 'cordoba', lat: -31.4201, lon: -64.1888, aliases: ['Ciudad de Córdoba', 'Córdoba Capital']},
  {name: 'Rosario', province: 'santa-fe', lat: -32.9442, lon: -60.6505},
  {name: 'Mendoza', province: 'mendoza', lat: -32.8895, lon: -68.8458, aliases: ['Ciudad de Mendoza', 'Mendoza Capital']},
  {name: 'San Miguel de Tucumán', province: 'tucuman', lat: -26.8083, lon: -65.2176, aliases: ['Tucumán', 'San Miguel']},
  {name: 'La Plata', province: 'buenos-aires', lat: -34.9214, lon: -57.9545, aliases: ['City Bell', 'Gonnet', 'Villa Elisa', 'Los Hornos', 'Tolosa']},
  {name: 'Mar del Plata', province: 'buenos-aires', lat: -38.0055, lon: -57.5426, aliases: ['General Pueyrredón', 'Mdq']},
  {name: 'Salta', province: 'salta', lat: -24.7821, lon: -65.4232, aliases: ['Ciudad de Salta', 'Salta Capital']},
  {name: 'Santa Fe', province: 'santa-fe', lat: -31.6333, lon: -60.7, aliases: ['Santa Fe de la Vera Cruz', 'Santa Fe Capital']},
  {name: 'San Juan', province: 'san-juan', lat: -31.5375, lon: -68.5364, aliases: ['Ciudad de San Juan', 'San Juan Capital']},
  {name: 'Resistencia', province: 'chaco', lat: -27.4512, lon: -58.9866},
  {name: 'Neuquén', province: 'neuquen', lat: -38.9516, lon: -68.0591, aliases: ['Neuquén Capital']},
  {name: 'Santiago del Estero', province: 'santiago-del-estero', lat: -27.7951, lon: -64.2615},
  {name: 'Corrientes', province: 'corrientes', lat: -27.4692, lon: -58.8306, aliases: ['Corrientes Capital']},
  {name: 'Posadas', province: 'misiones', lat: -27.3671, lon: -55.8961},
  {name: 'San Salvador de Jujuy', province: 'jujuy', lat: -24.1858, lon: -65.2995, aliases: ['Jujuy', 'San Salvador']},
  {name: 'Bahía Blanca', province: 'buenos-aires', lat: -38.7196, lon: -62.2724},
  {name: 'Paraná', province: 'entre-rios', lat: -31.7319, lon: -60.5238},
  {name: 'Formosa', province: 'formosa', lat: -26.1775, lon: -58.1781},
  {name: 'San Luis', province: 'san-luis', lat: -33.3017, lon: -66.3378},
  {name: 'La Rioja', province: 'la-rioja', lat: -29.4131, lon: -66.8558},
  {name: 'San Fernando del Valle de Catamarca', province: 'catamarca', lat: -28.4696, lon: -65.7795, aliases: ['Catamarca', 'San Fernando del Valle']},
  {name: 'Río Gallegos', province: 'santa-cruz', lat: -51.623, lon: -69.2168},
  {name: 'Comodoro Rivadavia', province: 'chubut', lat: -45.8641, lon: -67.4966},
  {name: 'Santa Rosa', province: 'la-pampa', lat: -36.6167, lon: -64.2833},
  {name: 'Viedma', province: 'rio-negro', lat: -40.82, lon: -63.03},
  {name: 'Rawson', province: 'chubut', lat: -43.3002, lon: -65.1023},
  {name: 'Ushuaia', province: 'tierra-del-fuego', lat: -54.79, lon: -68.31},
  {name: 'Río Grande', province: 'tierra-del-fuego', lat: -53.7877, lon: -67.7095},
  {name: 'Tolhuin', province: 'tierra-del-fuego', lat: -54.51, lon: -67.1956},
  // Gran Buenos Aires
  {name: 'San Justo', province: 'buenos-aires', lat: -34.69, lon: -58.57, aliases: ['La Matanza']},
  {name: 'González Catán', province: 'buenos-aires', lat: -34.7667, lon: -58.6333},
  {name: 'Gregorio de Laferrere', province: 'buenos-aires', lat: -34.75, lon: -58.5833, aliases: ['Laferrere']},
  {name: 'Isidro Casanova', province: 'buenos-aires', lat: -34.7, lon: -58.5833},
  {name: 'Ramos Mejía', province: 'buenos-aires', lat: -34.6411, lon: -58.565},
  {name: 'Quilmes', province: 'buenos-aires', lat: -34.7206, lon: -58.2546, aliases: ['Bernal', 'Ezpeleta']},
  {name: 'Lomas de Zamora', province: 'buenos-aires', lat: -34.7609, lon: -58.4063},
  {name: 'Banfield', province: 'buenos-aires', lat: -34.7447, lon: -58.3958},
  {name: 'Temperley', province: 'buenos-aires', lat: -34.7769, lon: -58.3961},
  {name: 'Lanús', province: 'buenos-aires', lat: -34.71, lon: -58.39, aliases: ['Remedios de Escalada', 'Gerli']},
  {name: 'Avellaneda', province: 'buenos-aires', lat: -34.688, lon: -58.353, aliases: ['Wilde', 'Sarandí', 'Dock Sud']},
  {name: 'Almirante Brown', province: 'buenos-aires', lat: -34.8, lon: -58.3833, aliases: ['Adrogué', 'Burzaco', 'Longchamps', 'Rafael Calzada', 'Claypole']},
  {name: 'Florencio Varela', province: 'buenos-aires', lat: -34.8272, lon: -58.3956},
  {name: 'Berazategui', province: 'buenos-aires', lat: -34.7639, lon: -58.2128},
  {name: 'Esteban Echeverría', province: 'buenos-aires', lat: -34.8167, lon: -58.4667, aliases: ['Monte Grande', 'Luis Guillón']},
  {name: 'Ezeiza', province: 'buenos-aires', lat: -34.8539, lon: -58.5236, aliases: ['Tristán Suárez']},
  {name: 'Morón', province: 'buenos-aires', lat: -34.6534, lon: -58.6198, aliases: ['Castelar', 'Haedo', 'El Palomar']},
  {name: 'Merlo', province: 'buenos-aires', lat: -34.6653, lon: -58.7275, aliases: ['Padua', 'San Antonio de Padua', 'Libertad']},
  {name: 'Moreno', province: 'buenos-aires', lat: -34.6506, lon: -58.7897, aliases: ['Paso del Rey', 'Francisco Álvarez']},
  {name: 'Ituzaingó', province: 'buenos-aires', lat: -34.6581, lon: -58.6703},
  {name: 'Hurlingham', province: 'buenos-aires', lat: -34.5886, lon: -58.6394, aliases: ['William C. Morris', 'Villa Tesei']},
  {name: 'Tres de Febrero', province: 'buenos-aires', lat: -34.6097, lon: -58.5633, aliases: ['Caseros', 'Ciudadela', 'Santos Lugares', 'Villa Bosch']},
  {name: 'San Martín', province: 'buenos-aires', lat: -34.575, lon: -58.55, aliases: ['General San Martín', 'Villa Ballester', 'San Andrés']},
  {name: 'Vicente López', province: 'buenos-aires', lat: -34.5267, lon: -58.4797, aliases: ['Olivos', 'Florida', 'Munro', 'La Lucila', 'Villa Martelli']},
  {name: 'San Isidro', province: 'buenos-aires', lat: -34.4708, lon: -58.5286, aliases: ['Martínez', 'Acassuso', 'Boulogne', 'Béccar', 'Villa Adelina']},
  {name: 'San Fernando', province: 'buenos-aires', lat: -34.4417, lon: -58.5597, aliases: ['Victoria']},
  {name: 'Tigre', province: 'buenos-aires', lat: -34.4264, lon: -58.5797, aliases: ['Nordelta', 'Don Torcuato', 'General Pacheco', 'Benavídez', 'El Talar']},
  {name: 'San Miguel', province: 'buenos-aires', lat: -34.5431, lon: -58.7122, aliases: ['Bella Vista', 'Muñiz']},
  {name: 'José C. Paz', province: 'buenos-aires', lat: -34.5167, lon: -58.7667, aliases: ['Jose Clemente Paz']},
  {name: 'Malvinas Argentinas', province: 'buenos-aires', lat: -34.5, lon: -58.7, aliases: ['Los Polvorines', 'Grand Bourg', 'Pablo Nogués']},
  {name: 'Pilar', province: 'buenos-aires', lat: -34.4587, lon: -58.9142, aliases: ['Del Viso', 'Derqui', 'Presidente Derqui']},
  {name: 'Escobar', province: 'buenos-aires', lat: -34.3483, lon: -58.7958, aliases: ['Belén de Escobar', 'Garín', 'Ingeniero Maschwitz']},
  {name: 'General Rodríguez', province: 'buenos-aires', lat: -34.6083, lon: -58.9522},
  {name: 'Marcos Paz', province: 'buenos-aires', lat: -34.7808, lon: -58.8378},
  {name: 'Cañuelas', province: 'buenos-aires', lat: -35.0517, lon: -58.7608},
  {name: 'Berisso', province: 'buenos-aires', lat: -34.8728, lon: -57.8858},
  {name: 'Ensenada', province: 'buenos-aires', lat: -34.8628, lon: -57.9097},
  {name: 'Presidente Perón', province: 'buenos-aires', lat: -34.9333, lon: -58.3833, aliases: ['Guernica']},
  {name: 'San Vicente', province: 'buenos-aires', lat: -35.0247, lon: -58.4228},
  // Interior de Buenos Aires
  {name: 'Campana', province: 'buenos-aires', lat: -34.1633, lon: -58.9592},
  {name: 'Zárate', province: 'buenos-aires', lat: -34.0981, lon: -59.0286},
  {name: 'Luján', province: 'buenos-aires', lat: -34.5703, lon: -59.105},
  {name: 'Tandil', province: 'buenos-aires', lat: -37.3217, lon: -59.1332},
  {name: 'Olavarría', province: 'buenos-aires', lat: -36.8927, lon: -60.3225},
  {name: 'Junín', province: 'buenos-aires', lat: -34.5856, lon: -60.9589},
  {name: 'Pergamino', province: 'buenos-aires', lat: -33.8897, lon: -60.5736},
  {name: 'San Nicolás de los Arroyos', province: 'buenos-aires', lat: -33.3342, lon: -60.2253, aliases: ['San Nicolás']},
  {name: 'Necochea', province: 'buenos-aires', lat: -38.5545, lon: -58.7396, aliases: ['Quequén']},
  {name: 'Azul', province: 'buenos-aires', lat: -36.7769, lon: -59.8585},
  {name: 'Chivilcoy', province: 'buenos-aires', lat: -34.8957, lon: -60.0167},
  {name: 'Mercedes', province: 'buenos-aires', lat: -34.6515, lon: -59.4307},
  {name: 'Tres Arroyos', province: 'buenos-aires', lat: -38.3739, lon: -60.2798},
  {name: 'Balcarce', province: 'buenos-aires', lat: -37.8462, lon: -58.2552},
  {name: 'Miramar', province: 'buenos-aires', lat: -38.2706, lon: -57.8389, aliases: ['General Alvarado']},
  {name: 'Villa Gesell', province: 'buenos-aires', lat: -37.2633, lon: -56.9731},
  {name: 'Pinamar', province: 'buenos-aires', lat: -37.1086, lon: -56.8606},
  {name: 'Santa Teresita', province: 'buenos-aires', lat: -36.5425, lon: -56.6893, aliases: ['La Costa', 'Mar de Ajó', 'San Bernardo', 'San Clemente del Tuyú']},
  {name: 'Chascomús', province: 'buenos-aires', lat: -35.5711, lon: -58.0089},
  {name: 'Dolores', province: 'buenos-aires', lat: -36.3132, lon: -57.6792},
  {name: 'Nueve de Julio', province: 'buenos-aires', lat: -35.4444, lon: -60.8831, aliases: ['9 de Julio']},
  {name: 'Bragado', province: 'buenos-aires', lat: -35.1191, lon: -60.4896},
  {name: 'Trenque Lauquen', province: 'buenos-aires', lat: -35.9706, lon: -62.7322},
  {name: 'Pehuajó', province: 'buenos-aires', lat: -35.8108, lon: -61.8968},
  {name: 'Lincoln', province: 'buenos-aires', lat: -34.8667, lon: -61.5333},
  {name: 'San Pedro', province: 'buenos-aires', lat: -33.6794, lon: -59.6669},
  {name: 'Punta Alta', province: 'buenos-aires', lat: -38.8759, lon: -62.0736},
  {name: 'Coronel Suárez', province: 'buenos-aires', lat: -37.4547, lon: -61.9334},
  {name: 'Carmen de Patagones', province: 'buenos-aires', lat: -40.7981, lon: -62.9831},
  // Córdoba
  {name: 'Río Cuarto', province: 'cordoba', lat: -33.1232, lon: -64.3493},
  {name: 'Villa María', province: 'cordoba', lat: -32.4075, lon: -63.2402},
  {name: 'San Francisco', province: 'cordoba', lat: -31.4278, lon: -62.0827},
  {name: 'Villa Carlos Paz', province: 'cordoba', lat: -31.4241, lon: -64.4978, aliases: ['Carlos Paz']},
  {name: 'Alta Gracia', province: 'cordoba', lat: -31.6529, lon: -64.4283},
  {name: 'Río Tercero', province: 'cordoba', lat: -32.173, lon: -64.1141},
  {name: 'Bell Ville', province: 'cordoba', lat: -32.6259, lon: -62.6887},
  {name: 'Jesús María', province: 'cordoba', lat: -30.9815, lon: -64.0942},
  {name: 'Cosquín', province: 'cordoba', lat: -31.245, lon: -64.4656},
  {name: 'La Falda', province: 'cordoba', lat: -31.0886, lon: -64.4897},
  {name: 'Villa Dolores', province: 'cordoba', lat: -31.9459, lon: -65.1896},
  {name: 'Marcos Juárez', province: 'cordoba', lat: -32.6978, lon: -62.105},
  {name: 'Laboulaye', province: 'cordoba', lat: -34.1266, lon: -63.391},
  {name: 'Cruz del Eje', province: 'cordoba', lat: -30.7264, lon: -64.8039},
  {name: 'Río Segundo', province: 'cordoba', lat: -31.6526, lon: -63.9099},
  {name: 'Villa Allende', province: 'cordoba', lat: -31.295, lon: -64.2953},
  {name: 'Unquillo', province: 'cordoba', lat: -31.23, lon: -64.32},
  {name: 'Arroyito', province: 'cordoba', lat: -31.42, lon: -63.05},
  // Santa Fe
  {name: 'Rafaela', province: 'santa-fe', lat: -31.2503, lon: -61.4867},
  {name: 'Venado Tuerto', province: 'santa-fe', lat: -33.7456, lon: -61.9688},
  {name: 'Reconquista', province: 'santa-fe', lat: -29.15, lon: -59.65},
  {name: 'Villa Gobernador Gálvez', province: 'santa-fe', lat: -33.0303, lon: -60.6339},
  {name: 'Santo Tomé', province: 'santa-fe', lat: -31.6667, lon: -60.7667},
  {name: 'Esperanza', province: 'santa-fe', lat: -31.4488, lon: -60.9317},
  {name: 'San Lorenzo', province: 'santa-fe', lat: -32.75, lon: -60.7333},
  {name: 'Casilda', province: 'santa-fe', lat: -33.0442, lon: -61.1681},
  {name: 'Villa Constitución', province: 'santa-fe', lat: -33.2278, lon: -60.3297},
  {name: 'Cañada de Gómez', province: 'santa-fe', lat: -32.8167, lon: -61.4},
  {name: 'Funes', province: 'santa-fe', lat: -32.9167, lon: -60.8167},
  {name: 'Granadero Baigorria', province: 'santa-fe', lat: -32.8569, lon: -60.7172},
  {name: 'Pérez', province: 'santa-fe', lat: -32.9983, lon: -60.7681},
  {name: 'Capitán Bermúdez', province: 'santa-fe', lat: -32.8226, lon: -60.7185},
  {name: 'Firmat', province: 'santa-fe', lat: -33.4594, lon: -61.4832},
  {name: 'Sunchales', province: 'santa-fe', lat: -30.9442, lon: -61.5614},
  {name: 'Rufino', province: 'santa-fe', lat: -34.2683, lon: -62.7126},
  {name: 'Gálvez', province: 'santa-fe', lat: -32.0294, lon: -61.2209},
  // Mendoza
  {name: 'Godoy Cruz', province: 'mendoza', lat: -32.9286, lon: -68.8358},
  {name: 'Guaymallén', province: 'mendoza', lat: -32.9, lon: -68.7833, aliases: ['Villa Nueva', 'Dorrego']},
  {name: 'Las Heras', province: 'mendoza', lat: -32.85, lon: -68.8167},
  {name: 'Maipú', province: 'mendoza', lat: -32.9833, lon: -68.7833},
  {name: 'Luján de Cuyo', province: 'mendoza', lat: -33.0367, lon: -68.8778, aliases: ['Chacras de Coria']},
  {name: 'San Rafael', province: 'mendoza', lat: -34.6177, lon: -68.3301},
  {name: 'San Martín', province: 'mendoza', lat: -33.0806, lon: -68.4681},
  {name: 'Rivadavia', province: 'mendoza', lat: -33.1833, lon: -68.4667},
  {name: 'Tunuyán', province: 'mendoza', lat: -33.5764, lon: -69.0153},
  {name: 'Tupungato', province: 'mendoza', lat: -33.3667, lon: -69.15},
  {name: 'General Alvear', province: 'mendoza', lat: -34.9797, lon: -67.6961},
  {name: 'Malargüe', province: 'mendoza', lat: -35.4752, lon: -69.5843},
  // Tucumán
  {name: 'Yerba Buena', province: 'tucuman', lat: -26.8167, lon: -65.3167},
  {name: 'Tafí Viejo', province: 'tucuman', lat: -26.7322, lon: -65.2592},
  {name: 'Banda del Río Salí', province: 'tucuman', lat: -26.8333, lon: -65.1667},
  {name: 'Concepción', province: 'tucuman', lat: -27.3433, lon: -65.5925},
  {name: 'Aguilares', province: 'tucuman', lat: -27.4338, lon: -65.6143},
  {name: 'Famaillá', province: 'tucuman', lat: -27.0541, lon: -65.4033},
  {name: 'Monteros', province: 'tucuman', lat: -27.1674, lon: -65.4983},
  {name: 'Lules', province: 'tucuman', lat: -26.9244, lon: -65.3378},
  {name: 'Tafí del Valle', province: 'tucuman', lat: -26.8526, lon: -65.7094},
  // Salta y Jujuy
  {name: 'San Ramón de la Nueva Orán', province: 'salta', lat: -23.1322, lon: -64.3266, aliases: ['Orán']},
  {name: 'Tartagal', province: 'salta', lat: -22.5164, lon: -63.8013},
  {name: 'General Güemes', province: 'salta', lat: -24.6667, lon: -65.05},
  {name: 'Metán', province: 'salta', lat: -25.4994, lon: -64.9733, aliases: ['San José de Metán']},
  {name: 'Rosario de la Frontera', province: 'salta', lat: -25.7969, lon: -64.9714},
  {name: 'Cafayate', province: 'salta', lat: -26.073, lon: -65.9761},
  {name: 'Palpalá', province: 'jujuy', lat: -24.2565, lon: -65.2116},
  {name: 'San Pedro de Jujuy', province: 'jujuy', lat: -24.2313, lon: -64.8661},
  {name: 'Libertador General San Martín', province: 'jujuy', lat: -23.8064, lon: -64.7876, aliases: ['Ledesma']},
  {name: 'Perico', province: 'jujuy', lat: -24.3817, lon: -65.1153},
  {name: 'Humahuaca', province: 'jujuy', lat: -23.2054, lon: -65.3505},
  // Noreste
  {name: 'Presidencia Roque Sáenz Peña', province: 'chaco', lat: -26.7852, lon: -60.4388, aliases: ['Sáenz Peña', 'Roque Sáenz Peña']},
  {name: 'Villa Ángela', province: 'chaco', lat: -27.5738, lon: -60.7153},
  {name: 'Charata', province: 'chaco', lat: -27.2144, lon: -61.188},
  {name: 'Barranqueras', province: 'chaco', lat: -27.4833, lon: -58.9333},
  {name: 'Goya', province: 'corrientes', lat: -29.14, lon: -59.2626},
  {name: 'Paso de los Libres', province: 'corrientes', lat: -29.7125, lon: -57.0877},
  {name: 'Curuzú Cuatiá', province: 'corrientes', lat: -29.7917, lon: -58.0546},
  {name: 'Mercedes', province: 'corrientes', lat: -29.1819, lon: -58.075},
  {name: 'Santo Tomé', province: 'corrientes', lat: -28.5492, lon: -56.041},
  {name: 'Esquina', province: 'corrientes', lat: -30.0144, lon: -59.5272},
  {name: 'Clorinda', province: 'formosa', lat: -25.2848, lon: -57.7185},
  {name: 'Pirané', province: 'formosa', lat: -25.7324, lon: -59.1088},
  {name: 'Oberá', province: 'misiones', lat: -27.4871, lon: -55.1199},
  {name: 'Eldorado', province: 'misiones', lat: -26.4084, lon: -54.6946},
  {name: 'Puerto Iguazú', province: 'misiones', lat: -25.5991, lon: -54.5736, aliases: ['Iguazú']},
  {name: 'Garupá', province: 'misiones', lat: -27.4818, lon: -55.8292},
  {name: 'Apóstoles', province: 'misiones', lat: -27.9146, lon: -55.7536},
  {name: 'Leandro N. Alem', province: 'misiones', lat: -27.6011, lon: -55.3239},
  // Entre Ríos
  {name: 'Concordia', province: 'entre-rios', lat: -31.3929, lon: -58.0209},
  {name: 'Gualeguaychú', province: 'entre-rios', lat: -33.0094, lon: -58.5172},
  {name: 'Concepción del Uruguay', province: 'entre-rios', lat: -32.4846, lon: -58.2321},
  {name: 'Gualeguay', province: 'entre-rios', lat: -33.1416, lon: -59.3097},
  {name: 'Villaguay', province: 'entre-rios', lat: -31.8653, lon: -59.0269},
  {name: 'Victoria', province: 'entre-rios', lat: -32.6184, lon: -60.1548},
  {name: 'Chajarí', province: 'entre-rios', lat: -30.7505, lon: -57.9796},
  {name: 'Colón', province: 'entre-rios', lat: -32.2232, lon: -58.1442},
  {name: 'La Paz', province: 'entre-rios', lat: -30.7444, lon: -59.6449},
  {name: 'Federal', province: 'entre-rios', lat: -30.9547, lon: -58.7833},
  // Cuyo y Noroeste
  {name: 'Rawson', province: 'san-juan', lat: -31.5333, lon: -68.5333, aliases: ['Villa Krause']},
  {name: 'Rivadavia', province: 'san-juan', lat: -31.5333, lon: -68.5833},
  {name: 'Chimbas', province: 'san-juan', lat: -31.4833, lon: -68.5167},
  {name: 'Santa Lucía', province: 'san-juan', lat: -31.54, lon: -68.4985},
  {name: 'Pocito', province: 'san-juan', lat: -31.6833, lon: -68.5833},
  {name: 'Caucete', province: 'san-juan', lat: -31.6513, lon: -68.2813},
  {name: 'Villa Mercedes', province: 'san-luis', lat: -33.6757, lon: -65.4578},
  {name: 'Merlo', province: 'san-luis', lat: -32.3429, lon: -65.0137, aliases: ['Villa de Merlo']},
  {name: 'Juana Koslay', province: 'san-luis', lat: -33.2833, lon: -66.25},
  {name: 'Chilecito', province: 'la-rioja', lat: -29.1619, lon: -67.4974},
  {name: 'La Banda', province: 'santiago-del-estero', lat: -27.7333, lon: -64.2333},
  {name: 'Termas de Río Hondo', province: 'santiago-del-estero', lat: -27.4929, lon: -64.8597, aliases: ['Las Termas']},
  {name: 'Añatuya', province: 'santiago-del-estero', lat: -28.4606, lon: -62.8347},
  {name: 'Frías', province: 'santiago-del-estero', lat: -28.6333, lon: -65.1333},
  {name: 'General Pico', province: 'la-pampa', lat: -35.6566, lon: -63.7568},
  {name: 'Toay', province: 'la-pampa', lat: -36.6726, lon: -64.3796},
  // Patagonia
  {name: 'San Carlos de Bariloche', province: 'rio-negro', lat: -41.1335, lon: -71.3103, aliases: ['Bariloche']},
  {name: 'General Roca', province: 'rio-negro', lat: -39.0333, lon: -67.5833, aliases: ['Roca']},
  {name: 'Cipolletti', province: 'rio-negro', lat: -38.9339, lon: -67.9903},
  {name: 'Villa Regina', province: 'rio-negro', lat: -39.1, lon: -67.0833},
  {name: 'Allen', province: 'rio-negro', lat: -38.9775, lon: -67.8269},
  {name: 'Cinco Saltos', province: 'rio-negro', lat: -38.8222, lon: -68.0628},
  {name: 'El Bolsón', province: 'rio-negro', lat: -41.9645, lon: -71.5352},
  {name: 'San Antonio Oeste', province: 'rio-negro', lat: -40.7319, lon: -64.9477, aliases: ['Las Grutas']},
  {name: 'Catriel', province: 'rio-negro', lat: -37.93, lon: -67.872},
  {name: 'Choele Choel', province: 'rio-negro', lat: -39.2667, lon: -65.6833},
  {name: 'Cutral Có', province: 'neuquen', lat: -38.9342, lon: -69.2304},
  {name: 'Plaza Huincul', province: 'neuquen', lat: -38.9256, lon: -69.2091},
  {name: 'Centenario', province: 'neuquen', lat: -38.8296, lon: -68.1318},
  {name: 'Plottier', province: 'neuquen', lat: -38.9667, lon: -68.2333},
  {name: 'Zapala', province: 'neuquen', lat: -38.8992, lon: -70.0544},
  {name: 'San Martín de los Andes', province: 'neuquen', lat: -40.1571, lon: -71.3535},
  {name: 'Villa La Angostura', province: 'neuquen', lat: -40.7617, lon: -71.6458},
  {name: 'Chos Malal', province: 'neuquen', lat: -37.3781, lon: -70.2709},
  {name: 'Trelew', province: 'chubut', lat: -43.249, lon: -65.3051},
  {name: 'Puerto Madryn', province: 'chubut', lat: -42.7692, lon: -65.0385},
  {name: 'Esquel', province: 'chubut', lat: -42.9115, lon: -71.3195},
  {name: 'Caleta Olivia', province: 'santa-cruz', lat: -46.4393, lon: -67.5281},
  {name: 'El Calafate', province: 'santa-cruz', lat: -50.3379, lon: -72.2648},
  {name: 'Pico Truncado', province: 'santa-cruz', lat: -46.7949, lon: -67.9573},
  {name: 'Puerto Deseado', province: 'santa-cruz', lat: -47.774, lon: -66.014},
  {name: 'Las Heras', province: 'santa-cruz', lat: -46.5419, lon: -68.9351},
  {name: 'Puerto San Julián', province: 'santa-cruz', lat: -49.306, lon: -67.7277, aliases: ['San Julián']},
];

const CITY_INDEX = new Map<string, ArgCity[]>();
for (const c of ARG_CITIES) {
  for (const label of [c.name, ...(c.aliases ?? [])]) {
    const key = normalize(label);
    if (!key) continue;
    const list = CITY_INDEX.get(key) ?? [];
    if (!list.includes(c)) list.push(c);
    CITY_INDEX.set(key, list);
  }
}

const CITY_PREFIX = /^(ciudad de|ciudad autonoma de|localidad de|partido de|municipio de|villa de|pueblo de) /;

/**
 * Busca una ciudad por nombre (sin importar tildes ni mayúsculas). Acepta "San Rafael (Mendoza)" o "Rosario, Santa Fe".
 * Si se pasa la provincia (id o nombre), solo devuelve ciudades de esa provincia.
 */
export function matchCity(city: string, provinceId?: string): {name: string; province: string; lat: number; lon: number} | null {
  const raw = String(city ?? '');
  let province = provinceId ? (ARG_PROVINCES.some((p) => p.id === provinceId) ? provinceId : matchProvince(provinceId)) : null;
  let base = raw;
  const paren = raw.match(/\(([^)]*)\)/);
  if (paren) {
    if (!province) province = matchProvince(paren[1]);
    base = raw.replace(/\([^)]*\)/g, ' ');
  }
  const parts = base.split(/[,;\-–]/);
  if (parts.length > 1 && !province) province = matchProvince(parts.slice(1).join(' '));
  const candidates = [normalize(base), normalize(parts[0])];
  for (const key of [...candidates]) {
    const stripped = key.replace(CITY_PREFIX, '');
    if (stripped !== key) candidates.push(stripped);
  }
  for (const key of candidates) {
    if (!key) continue;
    const list = CITY_INDEX.get(key);
    if (!list) continue;
    const hit = province ? list.find((c) => c.province === province) : list[0];
    if (hit) return {name: hit.name, province: hit.province, lat: hit.lat, lon: hit.lon};
  }
  if (province === 'caba') {
    const capital = ARG_CITIES[0];
    return {name: capital.name, province: capital.province, lat: capital.lat, lon: capital.lon};
  }
  return null;
}
