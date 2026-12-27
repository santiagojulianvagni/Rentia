// ¿Hay una versión más nueva de Rentia publicada que la que tiene abierta esta pestaña? El celular puede
// dejar una pestaña abierta por días: al volver a ella, si hay otra versión, la página se carga de nuevo.
export type UpdateStep='nada'|'recargar'|'avisar';

// - Recién abierta o al volver a la pestaña: se recarga sola, salvo que haya algo escrito o abierto.
// - Mientras se está usando: solo se avisa, para no cortar lo que se está haciendo.
// - Si ya se recargó por esa misma versión y sigue apareciendo la vieja, no se insiste: se avisa.
export function updateStep(input:{mine:string;latest:string|null|undefined;returning:boolean;busy:boolean;tried:string|null|undefined}):UpdateStep {
  if(!input.mine||!input.latest||input.latest===input.mine)return 'nada';
  // undefined: el navegador no deja guardar nada, así que no se puede saber si ya se probó.
  if(!input.returning||input.busy||input.tried===undefined||input.tried===input.latest)return 'avisar';
  return 'recargar';
}
