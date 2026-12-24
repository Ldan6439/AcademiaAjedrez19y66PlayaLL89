import { mkdir, copyFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const packageJson = require.resolve('stockfish/package.json');
const packageDir = dirname(packageJson);
const sourceDir = join(packageDir, 'bin');
const targetDir = 'public/engine';
await mkdir(targetDir, { recursive: true });
for (const file of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  await copyFile(join(sourceDir, file), join(targetDir, file));
}
await copyFile(join(packageDir, 'Copying.txt'), join(targetDir, 'Copying.txt'));
console.log('Stockfish 19 lite single-threaded and GPL-3.0 license copied to public/engine.');
