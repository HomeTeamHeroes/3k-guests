// The existing installation and operator commands default to Pajulahti.
// The package builders replace this constant, never a deployment variable.
export const productionCampus = 'pajulahti'

export function checkProductionCampus(campus) {
  if (!['pajulahti', 'kisakallio'].includes(campus)) throw Error('Invalid production campus')
  return campus
}
