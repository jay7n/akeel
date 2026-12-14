// Self-check: are the five SEALOS_OSS_* vars complete, and can we put/get/delete?
//   node scripts/check-oss.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'minio';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['.env', '.env.local']) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const keys = ['SEALOS_OSS_ENDPOINT', 'SEALOS_OSS_ACCESS_KEY', 'SEALOS_OSS_SECRET_KEY', 'SEALOS_OSS_BUCKET', 'SEALOS_OSS_PUBLIC_URL'];
const missing = keys.filter((k) => !process.env[k]);
if (missing.length) {
  console.log('OSS is NOT configured, missing:', missing.join(', '));
  process.exit(1);
}
const cfg = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
console.log('bucket :', cfg.SEALOS_OSS_BUCKET);
console.log('endpoint:', cfg.SEALOS_OSS_ENDPOINT);
console.log('public :', cfg.SEALOS_OSS_PUBLIC_URL);

const ep = new URL(cfg.SEALOS_OSS_ENDPOINT);
const client = new Client({
  endPoint: ep.hostname,
  port: ep.port ? Number(ep.port) : ep.protocol === 'https:' ? 443 : 80,
  useSSL: ep.protocol === 'https:',
  accessKey: cfg.SEALOS_OSS_ACCESS_KEY,
  secretKey: cfg.SEALOS_OSS_SECRET_KEY,
});

const key = `dev/check/ping-${Date.now()}.txt`;
const url = `${cfg.SEALOS_OSS_PUBLIC_URL.replace(/\/$/, '')}/${key}`;
await client.putObject(cfg.SEALOS_OSS_BUCKET, key, Buffer.from('ok'), 2, { 'Content-Type': 'text/plain' });
console.log('put    : ok');
const res = await fetch(url);
console.log('fetch  :', res.status, url);
await client.removeObject(cfg.SEALOS_OSS_BUCKET, key);
console.log('delete : ok');
process.exit(res.status === 200 ? 0 : 1);
