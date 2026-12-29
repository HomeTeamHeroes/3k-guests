// Shared by the HTTP API and the standalone MCP process. No guide data or server imports.
import { z } from 'zod'

export const contentId = z.string().regex(/^[a-zA-Z0-9_-]{1,70}$/)
export const contentText = z.string().max(8000)
export const contentDate = z.union([z.iso.date(), z.literal('')])
export const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

const page = { pageId: contentId, sectionId: contentId.optional(), itemId: contentId.optional() }
const card = { pageId: contentId, sectionId: contentId, itemId: contentId }
const copy = z
  .strictObject({ fi: contentText.optional(), en: contentText.optional(), sv: contentText.optional() })
  .refine((value) => Object.keys(value).length > 0)
  .describe('Provide one or more of fi, en and sv. Omitted translations stay unchanged.')
const change = z.discriminatedUnion('field', [
  z.strictObject({ ...page, field: z.enum(['title', 'body']), value: copy }),
  z.strictObject({ ...card, field: z.literal('cta'), value: copy }),
  z.strictObject({ ...card, field: z.enum(['from', 'until', 'eventStart']), value: contentDate }),
  z.strictObject({ ...card, field: z.literal('times'), day: z.enum(['daily', ...weekdays]), value: copy }),
  z.strictObject({ ...card, field: z.literal('exceptions'), date: z.iso.date(), value: copy }),
])

export const draftBatch = z.strictObject({
  version: z.number().int().positive().describe('Version of the saved Pajulahti draft you reviewed.'),
  changes: z.array(change).min(1).max(100),
})
