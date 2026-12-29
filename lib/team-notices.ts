import type { AreaId, Permissions } from './team-permissions';

// Avisos por mail que puede recibir cada persona del equipo, además del dueño. Cada uno pide ver las áreas de las que
// habla: si después le sacan ese permiso, el mail deja de llegarle.
export type NoticeGroup='despachos'|'carritos'|'facturacion'|'monotributo'|'semanal'|'urgente'|'importaciones'|'mercadolibre'|'anuncios'|'conexiones';
export const NOTICE_GROUPS:Array<{id:NoticeGroup;label:string;hint:string;needs:AreaId[];kinds:string[]}>=[
  {id:'despachos',label:'Ventas para despachar',hint:'Las de hoy y las atrasadas',needs:['productos'],kinds:['meli_ship_overdue','meli_ship_today','store_ship_overdue','store_ship_today']},
  {id:'carritos',label:'Carritos abandonados',hint:'Los nuevos, cada mañana',needs:['ventas'],kinds:['cart_new']},
  {id:'facturacion',label:'Facturas de ARCA',hint:'Las que hay que revisar y el cierre del mes',needs:['facturacion'],kinds:['invoicing_problem','invoicing_review','invoicing_month_end']},
  {id:'monotributo',label:'Monotributo',hint:'Cuando toca recategorizarse',needs:['finanzas'],kinds:['monotributo_recat']},
  {id:'semanal',label:'Resumen semanal',hint:'Los lunes, con la ganancia de la semana',needs:['ventas','finanzas'],kinds:['weekly_summary']},
  {id:'urgente',label:'Cosas urgentes',hint:'Lo que no puede esperar',needs:['ventas','finanzas'],kinds:['alerts']},
  {id:'importaciones',label:'Importaciones',hint:'Pagos que vencen y las que no llegaron',needs:['productos','finanzas'],kinds:['import_payment_soon','import_payment_overdue','import_late']},
  {id:'mercadolibre',label:'Publicaciones de Mercado Libre',hint:'Las que pasan a perder plata',needs:['productos','finanzas'],kinds:['meli_listing_losing','meli_fee_change']},
  {id:'anuncios',label:'Anuncios que pierden plata',hint:'Los que creaste desde Rentia',needs:['publicidad','finanzas'],kinds:['ad_losing']},
  {id:'conexiones',label:'Conexiones caídas',hint:'Cuando hay que volver a conectar algo',needs:['configuracion'],kinds:['connection_lost','connection_expiring']},
];
export const groupOfKind=(kind:string)=>NOTICE_GROUPS.find(group=>group.kinds.includes(kind))?.id??null;
export const canReceive=(permissions:Permissions,id:NoticeGroup)=>NOTICE_GROUPS.find(group=>group.id===id)!.needs.every(area=>permissions[area]!=='none');
export const receivable=(permissions:Permissions)=>NOTICE_GROUPS.filter(group=>canReceive(permissions,group.id));
export function normalizeNotices(value:unknown):NoticeGroup[] {
  const list=Array.isArray(value)?value:[];
  return NOTICE_GROUPS.map(group=>group.id).filter(id=>list.includes(id));
}
