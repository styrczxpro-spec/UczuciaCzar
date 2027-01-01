import { copyFile, mkdir, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publishDirectory = resolve(projectRoot, 'public');

await mkdir(publishDirectory, { recursive: true });
await copyFile(resolve(projectRoot, 'index.html'), resolve(publishDirectory, 'index.html'));
await cp(resolve(projectRoot, 'assets'), resolve(publishDirectory, 'assets'), { recursive: true });
