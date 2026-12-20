// `pnpm --filter @vargani/api storage:check`: checks the S3-compatible storage end to end.
// Creates the bucket if needed, uploads a small Marathi text file, downloads it through a
// signed URL (the way documents are opened in the app), compares it, then deletes it.
import { initConfig } from '../config/env';
import { S3Storage } from '../providers/storage/s3-storage';

const config = initConfig();
const storage = new S3Storage(config.s3);
const key = `healthcheck/${Date.now()}.txt`;
const content = 'वर्गणी storage check ✓';

console.log(`Storage endpoint: ${config.s3.endpoint}, bucket: ${config.s3.bucket}`);
await storage.ensureBucket();
await storage.put(key, content, 'text/plain; charset=utf-8');
const url = await storage.signedGetUrl(key, 60);
const response = await fetch(url);
const body = await response.text();
await storage.delete(key);

if (response.ok && body === content) {
  console.log('OK: upload, signed download and delete all work.');
} else {
  console.error(`FAILED: status ${response.status}, body ${JSON.stringify(body.slice(0, 200))}`);
  process.exit(1);
}
