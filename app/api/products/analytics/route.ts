import { NextResponse } from 'next/server';
import { productAnalytics } from '../../../../server/product-analytics';
import { route } from '../../../../server/http/route';

export const GET=route({},async({user,request})=>NextResponse.json(await productAnalytics(user.id,new URL(request.url))));
