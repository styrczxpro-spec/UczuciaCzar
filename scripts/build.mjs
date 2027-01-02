import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publishDirectory = resolve(projectRoot, 'public');

await mkdir(publishDirectory, { recursive: true });
const html = await readFile(resolve(projectRoot, 'index.html'), 'utf8');
const heroBackground = await readFile(resolve(projectRoot, 'hero-cosmos.webp'));
const heroSource = 'src="assets/hero-cosmos.webp"';
if (!html.includes(heroSource)) throw new Error('Hero background reference not found');
const page = html.replace(heroSource, 'src="data:image/webp;base64,' + heroBackground.toString('base64') + '"');
await writeFile(resolve(publishDirectory, 'index.html'), page, 'utf8');
const assetDirectory = resolve(publishDirectory, 'assets');
await mkdir(assetDirectory, { recursive: true });
for (const filename of ['hero-cosmos.webp', 'hero-wordmark.png']) {
  await copyFile(resolve(projectRoot, filename), resolve(assetDirectory, filename));
}

await copyFile(resolve(projectRoot, 'konto.html'), resolve(publishDirectory, 'konto.html'));
for (const filename of ['account.css', 'account.js']) await copyFile(resolve(projectRoot, 'shop-assets', filename), resolve(assetDirectory, filename));
