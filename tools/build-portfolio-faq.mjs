import {spawnSync} from 'node:child_process';
import {copyFile, readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {build} from 'esbuild';

const require = createRequire(import.meta.url);
const tailwind = path.join(path.dirname(require.resolve('@tailwindcss/cli/package.json')), 'dist/index.mjs');

export async function buildPortfolioFaq(source, target) {
  const license = await readFile(path.join(source, 'beui/LICENSE'), 'utf8');
  await Promise.all([
    build({
      entryPoints: [path.join(source, 'faq.tsx')],
      outfile: path.join(target, 'faq.js'),
      bundle: true,
      format: 'esm',
      target: 'es2022',
      minify: true,
      jsx: 'automatic',
      alias: {'@': path.join(source, 'beui')},
      external: ['/analytics.js'],
      define: {'process.env.NODE_ENV': '"production"'},
      legalComments: 'inline',
      banner: {js: `/*! beUI\n${license.trim()}\n*/`},
    }),
    copyFile(path.join(source, 'load.js'), path.join(target, 'faq-load.js')),
  ]);
  const css = spawnSync(process.execPath, [tailwind, '-i', path.join(source, 'faq.css'), '-o', path.join(target, 'faq.css'), '--minify'], {encoding: 'utf8', cwd: source});
  if (css.status !== 0) throw css.error ?? new Error(css.stderr);
}
