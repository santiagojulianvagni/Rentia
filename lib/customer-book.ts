import type {Person} from './customer-people';
import type {CustomersView, PeopleView} from '../server/customers-view';
import type {XlsxCell, XlsxSheet} from './xlsx-file';

// El Excel de Clientes: una hoja con cada persona (por su última venta, sin nombre ni teléfono: Rentia no los guarda), otra
// con las provincias y otra con los productos. say traduce los textos fijos.
const money=(value:number|null|undefined):XlsxCell=>value===null||value===undefined?null:{value:Math.round(value*100)/100,format:'money'};
const day=(iso:string)=>{const local=new Date(Date.parse(iso)-3*3600000);return Number.isNaN(local.getTime())?null:new Date(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate());};
const CHANNEL:Record<string,string>={tiendanube:'Tiendanube',shopify:'Shopify'};

export function customerBook(people:Person[],products:PeopleView['products'],provinces:CustomersView['geo']['provinces'],say:(text:string)=>string):XlsxSheet[] {
  return [
    {name:say('Clientes'),headers:['Última venta','Canal','Compras','Total comprado','Te dejó (antes de publicidad)','Primera compra','Última compra','Provincia','Qué llevó la última vez','Le escribiste'].map(say),
      rows:people.map(person=>[person.number?`#${person.number}`:person.orderId,CHANNEL[person.provider]||person.provider,person.orders,money(person.total),money(person.profit),day(person.firstAt),day(person.lastAt),person.province,person.product,person.mark?day(person.mark.at):null] satisfies XlsxCell[])},
    {name:say('Provincias'),headers:['Provincia','Ventas','Facturación','Te deja cada venta'].map(say),rows:provinces.map(row=>[row.name,row.orders,money(row.revenue),money(row.profitPerOrder)] satisfies XlsxCell[])},
    {name:say('Qué compran'),headers:['Producto','Clientes que entraron con él','De ellos, volvieron','Compras de los que vuelven'].map(say),rows:products.entry.map(row=>[row.name,row.customers,row.back,products.repeat.find(item=>item.name===row.name)?.orders||0] satisfies XlsxCell[]).concat(products.repeat.filter(row=>!products.entry.some(item=>item.name===row.name)).map(row=>[row.name,0,0,row.orders]))},
  ];
}
