import { isRentiaOwnerEmail } from './billing-checkout';

// Cuentas que no son clientes: no cuentan en los números de la administración. Lo que marca un dueño
// a mano (accounts.is_test) gana; sin marcar, se reconocen por el email.
const TEST_DOMAINS=['shopify.com','rentiaapp.com'];

export function looksLikeTestAccount(email:string) {
  const [local,domain]=email.trim().toLowerCase().split('@');
  if(!local||!domain)return false;
  if(TEST_DOMAINS.includes(domain))return true;
  // nombre+algo@gmail.com de un dueño de Rentia.
  const plus=local.indexOf('+');
  return plus>0&&isRentiaOwnerEmail(`${local.slice(0,plus)}@${domain}`);
}

export const isTestAccount=(account:{email:string;is_test?:boolean|number|null})=>account.is_test===null||account.is_test===undefined?looksLikeTestAccount(account.email):Boolean(account.is_test);
