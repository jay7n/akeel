import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Client as MinioClient } from 'minio';

const MIME = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.ppt': 'application/vnd.ms-powerpoint',
};

export function mimeFor(name) {
  return MIME[path.extname(name).toLowerCase()] || 'application/octet-stream';
}

export function createStorage(env) {
  const endpoint = env.SEALOS_OSS_ENDPOINT || '';
  const accessKey = env.SEALOS_OSS_ACCESS_KEY || '';
  const secretKey = env.SEALOS_OSS_SECRET_KEY || '';
  const bucket = env.SEALOS_OSS_BUCKET || '';
  const publicBase = (env.SEALOS_OSS_PUBLIC_URL || '').replace(/\/$/, '');
  const useS3 = !!(endpoint && accessKey && secretKey && bucket && publicBase);

  if (!useS3) {
    const mediaDir = env.MEDIA_DIR || path.join(env.DATA_DIR || './data', 'media');
    fs.mkdirSync(mediaDir, { recursive: true });
    return {
      kind: 'local',
      mediaDir,
      async put(key, buffer, contentType) {
        const file = path.join(mediaDir, key);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, buffer);
        return `/media/${key}`;
      },
      async remove(url) {
        if (!url || !url.startsWith('/media/')) return;
        const file = path.join(mediaDir, url.slice('/media/'.length));
        try { fs.unlinkSync(file); } catch {}
      },
      mimeFor,
    };
  }

  const parsed = new URL(endpoint);
  const client = new MinioClient({
    endPoint: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80,
    useSSL: parsed.protocol === 'https:',
    accessKey,
    secretKey,
  });
  return {
    kind: 's3',
    async put(key, buffer, contentType) {
      await client.putObject(bucket, key, buffer, buffer.length, {
        'Content-Type': contentType || 'application/octet-stream',
      });
      return `${publicBase}/${key}`;
    },
    async remove(url) {
      if (!url || !url.startsWith(publicBase + '/')) return;
      const key = url.slice(publicBase.length + 1);
      try { await client.removeObject(bucket, key); } catch {}
    },
    mimeFor,
  };
}

export function makeKey(kind, sceneId, originalName, env = process.env) {
  const ext = (path.extname(originalName) || '.bin').toLowerCase().replace(/[^.a-z0-9]/g, '');
  const safeScene = String(sceneId).replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  const stamp = Date.now();
  const rand = crypto.randomBytes(4).toString('hex');
  const envPrefix = env.NODE_ENV === 'production' ? 'prod' : 'dev';
  return `akeel/${envPrefix}/${kind}/${safeScene}/${stamp}-${rand}${ext}`;
}
