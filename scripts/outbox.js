import { scheduled } from '../postgres/scheduled.js'

try {
  console.log(await scheduled(process.env))
} catch {
  console.error('Survey processing failed. Check the worker environment, database and queue age.')
  process.exitCode = 1
}
