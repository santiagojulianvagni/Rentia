import { z } from 'zod';
import { claimCelebration } from '../../../../db/achievements';
import { route } from '../../../../server/http/route';

const Body=z.object({id:z.string().regex(/^(day|week|month|orders)-[\d-]{1,12}$/)});

// Renti festeja cada récord una sola vez por persona, en cualquier aparato. show: si todavía no lo vio.
export const POST=route({origin:'same',body:Body,invalidBody:'invalid_record'},async({user,body})=>({show:await claimCelebration(user.id,user.clerkUserId||user.email,body.id)}));
