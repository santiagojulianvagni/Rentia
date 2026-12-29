import type {ImportRecord} from './imports';

// Ejemplo inventado para mostrar cómo se ve una importación cargada antes de tener la primera. No se guarda.
const shift=(day:string,days:number)=>new Date(Date.parse(`${day}T12:00:00Z`)+days*86_400_000).toISOString().slice(0,10);
export function importExample(today:string,usdRate:number|null):ImportRecord {
  const rate=Math.round((usdRate||1450)*.97);
  return {id:0,name:'Anteojos de sol · temporada',split:'value',planned:false,arrivalDate:shift(today,18),received:false,receivedOn:null,recoversIva:true,applied:{},
    lines:[{variantId:null,name:'Anteojos polarizados',units:1200,price:3.1,lost:0},{variantId:null,name:'Estuche rígido',units:1200,price:.8,lost:0}],
    payments:[{concept:'sena',amount:1404,currency:'USD',date:shift(today,-45),paid:true,paidOn:shift(today,-45),rate:Math.round(rate*.98)},{concept:'saldo',amount:3276,currency:'USD',date:shift(today,-12),paid:true,paidOn:shift(today,-12),rate},{concept:'flete',amount:1150,currency:'USD',date:shift(today,4),paid:false},{concept:'impuestos',amount:2_700_000,currency:'ARS',date:shift(today,16),paid:false},{concept:'iva',amount:2_350_000,currency:'ARS',date:shift(today,16),paid:false},{concept:'despachante',amount:480_000,currency:'ARS',date:shift(today,18),paid:false}]};
}
