import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publishDirectory = resolve(projectRoot, 'public');

await mkdir(publishDirectory, { recursive: true });
await copyFile(resolve(projectRoot, 'index.html'), resolve(publishDirectory, 'index.html'));
const assetDirectory = resolve(publishDirectory, 'assets');
await mkdir(assetDirectory, { recursive: true });
for (const filename of ['hero-cosmos.webp', 'hero-wordmark.png']) {
  await copyFile(resolve(projectRoot, filename), resolve(assetDirectory, filename));
}
