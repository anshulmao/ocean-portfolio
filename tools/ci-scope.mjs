import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

// Only these inputs are consumed by the flat reading site, not the 3D world.
// Shared portfolio content, runtime, assets, build/test code and workflows
// deliberately fall through to the full suite.
const readingPaths = new Set([
  'README.md',
  'writing/README.md',
  'design/four-directions/blog.css',
  'design/four-directions/daybreak.css',
  'design/four-directions/daybreak-project.css',
  'design/four-directions/daybreak-controls.css',
]);
const article = /^writing\/[a-z0-9][a-z0-9-]*\.json$/;
const articleImage = /^writing\/media\/[a-z0-9][a-z0-9._-]*\.(?:avif|jpe?g|png|webp)$/i;

export function scopeFor(paths) {
  return paths.length && paths.every(path => readingPaths.has(path) || article.test(path) || articleImage.test(path))
    ? 'reading'
    : 'full';
}

export function detectScope({event, base, git = args => execFileSync('git', args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']})}) {
  if (event !== 'pull_request' || !/^[0-9a-f]{40}$/.test(base ?? '')) return 'full';
  try {
    // On PR CI, HEAD is GitHub's tested merge ref; trust the classification
    // only if its first parent is the exact base from this event.
    if (git(['rev-parse', 'HEAD^1']).trim() !== base) return 'full';
    // Treat a rename as both deletion and addition so both paths are checked.
    const paths = git(['diff', '--name-only', '-z', '--no-renames', base, 'HEAD', '--']).split('\0').filter(Boolean);
    return scopeFor(paths);
  } catch {
    return 'full';
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(detectScope({event: process.env.GITHUB_EVENT_NAME, base: process.env.BASE_SHA}));
}
