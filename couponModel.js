import { z } from 'zod'
import { instant } from './couponRules.js'

export const tags = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._&+-]*$/u),
  )
  .max(30)
  .transform((values) => [...new Set(values.map((t) => t.normalize('NFC').toLowerCase()))])
const id = z.number().int().positive().optional()
export const memberInput = z.object({
  id,
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().max(254).email(),
  tags,
})
const date = z.string().regex(/^20\d\d-\d\d-\d\dT\d\d:\d\d$/)
const translation = (n) =>
  z.object({ fi: z.string().trim().max(n), en: z.string().trim().max(n), sv: z.string().trim().max(n) })
export const couponInput = z
  .object({
    id,
    title: translation(110).refine((t) => t.fi || t.en),
    benefit: z.string().trim().min(1).max(50),
    terms: translation(1600),
    code: z.string().trim().max(80),
    from: date,
    until: date.or(z.literal('')),
    audience: z.enum(['public', 'member', 'event', 'tagged']),
    tags,
    event: z.string().trim().max(64),
    enabled: z.boolean(),
  })
  .transform((c) => ({ ...c, starts: instant(c.from), ends: c.until ? instant(c.until) : null }))
  .refine(
    (c) =>
      Number.isFinite(c.starts) &&
      (c.ends === null || c.ends > c.starts) &&
      (c.audience !== 'public' || !c.tags.length) &&
      (c.audience !== 'tagged' || c.tags.length > 0) &&
      (c.audience === 'event' ? !!c.event : c.event === ''),
  )
