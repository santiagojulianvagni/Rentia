import type { BusinessAlert } from './alerts';
import { inventoryPlan, inventoryTotals, type StockLink } from './inventory-plan';
import { mergeLinkedStock, overOffered } from './stock-packs';
import { EXAMPLE_TAX_PERCENT, taxNoticeVisible, type TaxSetupView } from './tax-setup';

// «Para ganar más» en Acciones: plata que está quieta o números que faltan. No son urgencias, así que no suman a
// la campanita. Cada una sale solo si hay algo para hacer.
type StockRow={variant_id:number;provider:string;product_name:string;stock:number|null;units_sold:number;effective_cost:number;stock_places?:unknown};
export function opportunities(input:{newCarts?:number;carts:{pendingContact:number;pendingContactValue:number}|null;products:StockRow[]|null;stockLinks:StockLink[];taxSetup:TaxSetupView|null|undefined;money:(value:number)=>string;now?:number}):BusinessAlert[] {
  const {money}=input,list:BusinessAlert[]=[];
  if(input.taxSetup&&input.taxSetup.base>0&&taxNoticeVisible(input.taxSetup,input.now)) {
    const missing=input.taxSetup.base*EXAMPLE_TAX_PERCENT/100;
    list.push({id:'taxes',kind:'info',icon:'%',title:'Cargá tus impuestos por venta',detail:`Hoy están en 0 %, así que tu ganancia real puede ser menor. Por ejemplo, con 3,5 % de Ingresos Brutos serían ${money(missing)} menos en estos 30 días.`,action:'Cargar mis impuestos',section:'configuracion',focus:'impuestos',things:[{name:'',level:1}]});
  }
  const carts=input.carts;
  if(carts&&carts.pendingContact>(input.newCarts||0))list.push({id:'carts',kind:'info',icon:'🛒',title:carts.pendingContact===1?'1 carrito sin contactar':`${carts.pendingContact} carritos sin contactar`,detail:'Dejaron sus datos y no terminaron de pagar. Un mensaje a tiempo puede recuperar algunos.',action:'Escribirles',section:'carritos',amount:{value:carts.pendingContactValue,label:'en esos carritos'},things:[{name:'',level:carts.pendingContact}]});
  if(input.products) {
    const over=overOffered(input.products,input.stockLinks),worst=over[0];
    if(worst)list.push({id:'over-offered',kind:'info',icon:'◈',title:over.length===1?'1 publicación ofrece más de lo que tenés':`${over.length} publicaciones ofrecen más de lo que tenés`,detail:`${worst.row.product_name} ofrece ${worst.offers.toLocaleString('es-AR')} y te alcanza para ${worst.canMake.toLocaleString('es-AR')}. Podrías vender algo que no tenés.`,action:'Ver cuáles',section:'inventario'});
    const {dead,deadValue}=inventoryTotals(mergeLinkedStock(input.products,input.stockLinks).map(row=>({...row,plan:inventoryPlan({stock:row.stock,unitsSold:row.units_sold,unitCost:row.effective_cost})})));
    const top=dead[0];
    if(top&&deadValue>0) {
      const units=top.plan.stock||0,where=`${units.toLocaleString('es-AR')} ${units===1?'unidad':'unidades'}`;
      list.push({id:'dead-stock',kind:'info',icon:'◈',title:dead.length===1?'1 producto con stock no se vende':`${dead.length} productos con stock no se venden`,detail:`No vendieron nada en los últimos 30 días. El que más plata tiene parada es ${top.product_name}: ${where}, ${money(top.plan.value)} de costo.`,action:'Ver esos productos',section:'inventario:sinmov',amount:{value:deadValue,label:'parados, al costo'},things:dead.slice(0,25).map(row=>({name:String(row.variant_id),level:1}))});
    }
  }
  return list;
}
