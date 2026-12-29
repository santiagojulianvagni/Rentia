import { cartProvider, type AbandonedCart } from './abandoned-carts';
import { channelRates, type ChannelInput } from './launch-simulator';

// Lo que le queda a la tienda si el carrito se compra: el total menos el costo de los productos, las comisiones, los
// impuestos, los otros costos por venta y el envío, con los promedios reales de ese canal en los últimos 30 días.
// La publicidad no se resta: ya está pagada, compre o no.
export type CartChannel=ChannelInput&{provider:string};
export type CartProduct={provider:string;external_variant_id:string;effective_cost:number;stock:number|null};
export type CartNumbers={costs:Map<string,number>;stock:Map<string,number|null>;rates:Map<string,ReturnType<typeof channelRates>>};
const key=(provider:string,variant:string)=>`${provider}:${variant}`;

export function cartNumbers(channels:CartChannel[],products:CartProduct[]):CartNumbers {
  return {
    costs:new Map(products.map(row=>[key(row.provider,String(row.external_variant_id)),Number(row.effective_cost)||0])),
    stock:new Map(products.map(row=>[key(row.provider,String(row.external_variant_id)),row.stock===null||row.stock===undefined?null:Number(row.stock)])),
    rates:new Map(channels.filter(row=>row.provider==='tiendanube'||row.provider==='shopify').map(row=>[row.provider,channelRates(row)])),
  };
}

type Cart=Pick<AbandonedCart,'externalId'|'total'|'items'>;
// null: falta el costo de algún producto o todavía no hubo ventas para saber las comisiones.
export function cartProfit(cart:Cart,numbers:CartNumbers,discountPercent=0):number|null {
  const provider=cartProvider(cart),rates=numbers.rates.get(provider);
  if(!rates||!cart.items.length)return null;
  let cost=0;
  for(const item of cart.items) {
    const unit=item.variantId?numbers.costs.get(key(provider,item.variantId)):undefined;
    if(!unit)return null;
    cost+=unit*item.quantity;
  }
  const price=cart.total*(1-Math.min(100,Math.max(0,discountPercent))/100);
  return price*(1-rates.commissionRate-rates.taxRate-rates.otherRate)-rates.shippingPerOrder-cost;
}

// Productos del carrito que hoy no alcanzan para armar el pedido. Sin control de stock, no se avisa.
export function cartOutOfStock(cart:Cart,numbers:CartNumbers):string[] {
  const provider=cartProvider(cart);
  return cart.items.filter(item=>{const stock=item.variantId?numbers.stock.get(key(provider,item.variantId)):null;return typeof stock==='number'&&stock<item.quantity;}).map(item=>item.name);
}
