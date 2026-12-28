import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'

export function euArchive(env) {
  const {
    GUIDE_R2_ACCOUNT: account,
    GUIDE_R2_BUCKET: Bucket,
    GUIDE_R2_KEY: accessKeyId,
    GUIDE_R2_SECRET: secretAccessKey,
  } = env
  if (
    !/^[a-f0-9]{32}$/.test(account) ||
    !Bucket ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(Bucket) ||
    !accessKeyId ||
    !secretAccessKey
  )
    throw Error('Provide the isolated EU backup bucket and scoped credentials')
  const s3 = new S3Client({
    region: 'auto',
    endpoint: 'https://' + account + '.eu.r2.cloudflarestorage.com',
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  })
  return {
    async get(Key) {
      try {
        const { Body } = await s3.send(new GetObjectCommand({ Bucket, Key }))
        return Buffer.from(await Body.transformToByteArray())
      } catch (error) {
        if (error.name === 'NoSuchKey') return null
        throw error
      }
    },
    put: (Key, Body) =>
      s3.send(
        new PutObjectCommand({
          Bucket,
          Key,
          Body,
          IfNoneMatch: '*',
          ContentType: 'application/octet-stream',
        }),
      ),
    close: () => s3.destroy(),
  }
}
