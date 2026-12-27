import { currentUser } from '@clerk/nextjs/server';
import { isRentiaOwnerEmail } from '../lib/billing-checkout';

// Administración de Rentia: solo los dueños, identificados por la huella de su email. Solo cuenta el
// email principal y verificado por Clerk. Devuelve ese email, o null si no es un dueño.
export async function rentiaOwner() {
  const user=await currentUser();
  const primary=user?.emailAddresses.find(item=>item.id===user.primaryEmailAddressId);
  if (!primary||primary.verification?.status!=='verified') return null;
  return isRentiaOwnerEmail(primary.emailAddress)?primary.emailAddress:null;
}
