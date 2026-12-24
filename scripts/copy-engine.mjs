import { mkdir, copyFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const packageJson = require.resolve('stockfish/package.json');
const sourceDir = join(dirname(packageJson), 'bin');
const targetDir = 'public/engine';
await mkdir(targetDir, { recursive: true });
for (const file of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  await copyFile(join(sourceDir, file), join(targetDir, file));
}
console.log('Stockfish 19 lite single-threaded copied to public/engine.');
