// Preguntas del onboarding sobre el negocio. Las opciones son fijas: el servidor solo acepta
// estos valores.
export const BUSINESS_CATEGORIES=[['indumentaria','Indumentaria y calzado'],['cosmetica','Cosmética y cuidado personal'],['suplementos','Suplementos y salud'],['hogar','Hogar y deco'],['electronica','Electrónica'],['otro','Otro rubro']] as const;
// Un tramo por plan de Rentia, para que el plan sugerido salga directo de la respuesta.
export const MONTHLY_ORDERS=[['0-100','Hasta 100'],['100-300','100 a 300'],['300-1000','300 a 1.000'],['1000-5000','1.000 a 5.000'],['5000-10000','5.000 a 10.000'],['10000+','Más de 10.000']] as const;
// Lo que falta en "Contanos sobre tu tienda" (el registro lo muestra como lista).
export function missingStoreFields(form:{name:string;store:string;category:string;monthlyOrders:string;taxCondition:string;acceptTerms:boolean}) {
  return [
    !form.name.trim()&&'Escribir tu nombre',
    !form.store.trim()&&'Escribir el nombre de la tienda',
    !form.category&&'Elegir qué vendés',
    !form.monthlyOrders&&'Elegir cuántas órdenes tenés por mes',
    !form.taxCondition&&'Elegir tu condición fiscal',
    !form.acceptTerms&&'Aceptar los Términos y la Política de privacidad',
  ].filter((item):item is string=>Boolean(item));
}
export const TAX_CONDITIONS=[['monotributo','Monotributo'],['responsable_inscripto','Responsable inscripto'],['exento','Exento'],['no_se','Todavía no sé']] as const;
export const MAIN_GOALS=[['ganancia','Saber cuánto gano de verdad'],['publicidad','Controlar mi publicidad'],['costos','Ordenar costos y stock'],['planificar','Planificar el mes']] as const;

export type BusinessProfile={category:string|null;categoryDetail:string|null;monthlyOrders:string|null;taxCondition:string|null;goal:string|null;cuit:string|null};

// Dígito verificador del CUIT (mismo cálculo que ARCA).
export function validCuitDigits(value:string) {
  if (!/^\d{11}$/.test(value)) return false;
  const weights=[5,4,3,2,7,6,5,4,3,2];
  let check=11-weights.reduce((sum,weight,index)=>sum+weight*Number(value[index]),0)%11;
  if (check===11) check=0;
  return check!==10&&check===Number(value[10]);
}

// "Otro rubro": texto libre corto, sin caracteres de control ni marcas.
function categoryDetail(category:string|null,value:unknown) {
  if (category!=='otro'||typeof value!=='string') return null;
  const clean=value.replace(/[\u0000-\u001f\u007f<>]/g,'').replace(/\s+/g,' ').trim().slice(0,60);
  return clean||null;
}

const allowed=(options:ReadonlyArray<readonly [string,string]>,value:unknown)=>typeof value==='string'&&options.some(([id])=>id===value)?value:null;

export function parseBusinessProfile(body:Record<string,unknown>):BusinessProfile {
  const category=allowed(BUSINESS_CATEGORIES,body.category);
  const cuit=typeof body.cuit==='string'?body.cuit.replace(/\D/g,''):'';
  return {category,categoryDetail:categoryDetail(category,body.categoryDetail),monthlyOrders:allowed(MONTHLY_ORDERS,body.monthlyOrders),taxCondition:allowed(TAX_CONDITIONS,body.taxCondition),goal:allowed(MAIN_GOALS,body.goal),cuit:validCuitDigits(cuit)?cuit:null};
}

// Plan sugerido según las órdenes por mes que declara la tienda.
export const SUGGESTED_PLAN:Record<string,string>={'0-100':'Gratis','100-300':'Starter','300-1000':'Growth','1000-5000':'Pro','5000-10000':'Scale','10000+':'Enterprise'};

// Sección del panel que se abre primero según el objetivo.
export const GOAL_SECTION:Record<string,string>={ganancia:'resumen',publicidad:'publicidad',costos:'costos',planificar:'cashflow'};
