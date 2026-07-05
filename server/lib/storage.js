import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { config } from '../config.js';

const localDir = path.join(process.cwd(), 'uploads');
if (config.storage.demoMode && !fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });

function client() {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${config.storage.r2.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.storage.r2.accessKeyId,
      secretAccessKey: config.storage.r2.secretAccessKey
    }
  });
}

// Returns a pre-signed PUT URL the client uploads directly to (spec §4.3) so
// the API never proxies media bytes. Falls back to a local-disk write path
// when R2 isn't configured (dev/demo only — not durable across deploys).
export async function createUploadUrl(contentType, extHint = '') {
  const key = `uploads/${randomUUID()}${extHint}`;

  if (config.storage.demoMode) {
    return {
      uploadUrl: `/v1/media/local-upload/${encodeURIComponent(key)}`,
      publicUrl: `/media/${encodeURIComponent(key)}`,
      key,
      expiresIn: 300,
      local: true
    };
  }

  const cmd = new PutObjectCommand({ Bucket: config.storage.r2.bucket, Key: key, ContentType: contentType });
  const uploadUrl = await getSignedUrl(client(), cmd, { expiresIn: 300 });
  const publicUrl = `${config.storage.r2.publicBase.replace(/\/$/, '')}/${key}`;
  return { uploadUrl, publicUrl, key, expiresIn: 300, local: false };
}

export async function saveLocalUpload(key, buffer) {
  const filePath = path.join(localDir, path.basename(key));
  fs.writeFileSync(filePath, buffer);
  return `/media/${path.basename(key)}`;
}

export function localMediaPath(filename) {
  return path.join(localDir, path.basename(filename));
}

// Private-bucket upload for society verification documents — never gets a
// public URL, only short-lived signed GET URLs for committee reviewers.
export async function uploadPrivateDocument(buffer, contentType, extHint = '') {
  const key = `private-docs/${randomUUID()}${extHint}`;
  if (config.storage.demoMode) {
    const filePath = path.join(localDir, path.basename(key));
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, buffer);
    return key;
  }
  await client().send(new PutObjectCommand({
    Bucket: config.storage.r2.bucket,
    Key: key,
    Body: buffer,
    ContentType: contentType
  }));
  return key;
}

export async function signedReadUrl(key) {
  if (config.storage.demoMode) {
    return `/v1/media/local-doc/${encodeURIComponent(key)}`;
  }
  const cmd = new GetObjectCommand({ Bucket: config.storage.r2.bucket, Key: key });
  return getSignedUrl(client(), cmd, { expiresIn: 300 });
}
