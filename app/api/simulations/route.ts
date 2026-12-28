import { z } from 'zod';
import { addScenarios, deleteScenario, listScenarios } from '../../../db/simulator-scenarios';
import { ScenarioBody } from '../../../lib/simulator-scenarios';
import { HttpError, route } from '../../../server/http/route';

// Escenarios del simulador de lanzamiento (área Publicidad): son de la tienda. Los guarda y borra quien edita el área.
// Se aceptan varios juntos para pasar a la cuenta los que estaban guardados en el navegador.
const SaveBody=z.object({scenarios:z.array(ScenarioBody).min(1).max(12)});
const DeleteBody=z.object({id:z.number().int().positive()});

export const GET=route({},async({user})=>({scenarios:await listScenarios(user.id)}));

export const POST=route({access:'manager',origin:'same',body:SaveBody,invalidBody:'invalid_scenario'},async({user,body})=>{
  if(!await addScenarios(user.id,body.scenarios,user.clerkUserId||user.email||null))throw new HttpError(409,'too_many_scenarios');
  return {scenarios:await listScenarios(user.id)};
});

export const DELETE=route({access:'manager',origin:'same',body:DeleteBody,invalidBody:'invalid_scenario'},async({user,body})=>{
  if(!await deleteScenario(user.id,body.id))throw new HttpError(404,'scenario_not_found');
  return {scenarios:await listScenarios(user.id)};
});
