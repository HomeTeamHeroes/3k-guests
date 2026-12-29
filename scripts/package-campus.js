import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { checkProductionCampus } from '../postgres/productionCampus.js'

// Each standalone output pins one campus before it leaves the builder.
export async function pinCampus(root, campus) {
  const file = 'postgres/productionCampus.js'
  const source = await readFile(file, 'utf8')
  const pin = "export const productionCampus = 'pajulahti'"
  if (!source.includes(pin)) throw Error('Missing production campus pin')
  const replacement = "export const productionCampus = '" + checkProductionCampus(campus) + "'"
  await writeFile(join(root, file), source.replace(pin, replacement))
}
