// Vercel can assign a new project's first deployment to Production by default.
// Fail the build before any static page is served there.
if (process.env.VERCEL_ENV !== 'preview' || !process.env.PAJULAHTI_POC_DATABASE_URL)
  throw new Error('This proof can only build in a configured Vercel Preview environment.')
