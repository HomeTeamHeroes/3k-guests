// This entry path is reserved for the protected rehearsal project.
export function stagingOrigin(env) {
  if (!env.VERCEL && !env.GUIDE_STAGING_ORIGIN && !env.GUIDE_STAGING_PROJECT_ID) return null
  const origin = env.GUIDE_STAGING_ORIGIN
  if (
    env.VERCEL !== '1' ||
    env.VERCEL_ENV !== 'production' ||
    !/^prj_[A-Za-z0-9]+$/.test(env.GUIDE_STAGING_PROJECT_ID) ||
    env.VERCEL_PROJECT_ID !== env.GUIDE_STAGING_PROJECT_ID ||
    !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin) ||
    origin !== 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL ||
    env.GUIDE_PG_ENV !== 'staging' ||
    !env.GUIDE_PG_ID ||
    !env.GUIDE_PG_URL ||
    !env.GUIDE_STAFF_MFA_KEY ||
    !env.GUIDE_BLOB_READ_WRITE_TOKEN ||
    env.GUIDE_ENV ||
    env.DATA_DIR ||
    env.GUIDE_OPERATOR_URL ||
    env.GUIDE_MIGRATION_URL ||
    env.GUIDE_BACKUP_URL ||
    env.GUIDE_RESTORE_URL ||
    env.GUIDE_RECOVERY_KEY_FILE ||
    env.GUIDE_R2_SECRET ||
    env.PHOTO_REUSE_CONFIRMED ||
    Object.keys(env).some((name) => name.startsWith('SURVEY_SMTP_'))
  )
    throw new Error('Invalid protected staging environment')
  return origin
}
