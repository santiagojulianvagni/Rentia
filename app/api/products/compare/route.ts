import { NextResponse } from 'next/server';
import { lastSales } from '../../../../db/product-compare';
import { productAnalytics } from '../../../../server/product-analytics';
import { route } from '../../../../server/http/route';

// Lo que Productos necesita para comparar: las ventas por variante del período anterior (el que pide la URL) y cuándo
// fue la última venta de cada una.
export const GET=route({},async({user,url})=>{
  const [{products},last]=await Promise.all([productAnalytics(user.id,url),lastSales(user.id)]);
  return NextResponse.json({products,lastSales:last});
});
