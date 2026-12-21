import { deleteMercadoPagoConnection } from '../../../../../db/mercadopago';
import { route } from '../../../../../server/http/route';

// Desconectar Mercado Pago: Rentia borra el permiso guardado y la foto de tu cuenta. En Mercado Pago
// podés además quitarle el acceso a la app desde la seguridad de tu cuenta.
export const POST=route({access:'manager',origin:'same'},async({user})=>({ok:true,disconnected:await deleteMercadoPagoConnection(user.id)}));
