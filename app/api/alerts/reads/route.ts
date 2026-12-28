import { z } from 'zod';
import { deleteAlertReads, getAlertReads, saveAlertReads } from '../../../../db/database';
import { ALERT_MARK, type AlertMark } from '../../../../lib/alert-marks';
import { route } from '../../../../server/http/route';

const keys=z.array(z.string().min(1).max(300)).min(1).max(50);
const Body=z.object({keys,state:z.custom<AlertMark>(value=>typeof value==='string'&&ALERT_MARK.test(value))});
const Removed=z.object({keys});

// Cada persona marca sus propias alertas; no cambia lo que ven los demás del equipo.
const viewer=(user:{clerkUserId:string|null;email:string})=>user.clerkUserId||user.email;

export const GET=route({},async({user})=>({reads:await getAlertReads(user.id,viewer(user))}));
export const POST=route({origin:'same',body:Body,invalidBody:'invalid_alert_reads'},async({user,body})=>({reads:await saveAlertReads(user.id,viewer(user),body.keys,body.state)}));
// Volver a mostrar una alerta que se había sacado de la lista.
export const DELETE=route({origin:'same',body:Removed,invalidBody:'invalid_alert_reads'},async({user,body})=>({reads:await deleteAlertReads(user.id,viewer(user),body.keys)}));
