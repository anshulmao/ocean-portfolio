import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function copyAnalyticsSDK(destination) {
  await fs.mkdir(path.join(destination,'vendor'),{recursive:true});
  // The slim build: analytics.js turns off everything the full one adds (autocapture, session recording, surveys,
  // feature flags, heatmaps, exception and performance capture), so that code would only be downloaded. What the
  // portfolio uses is in both and behaves the same: init with its loaded and before_send hooks, capture, opting in
  // and out, the page-leave event, storage in localStorage and no cookie. Less than half the bytes (169 KB, was 385).
  await fs.copyFile(path.join(root,'node_modules/posthog-js/dist/module.slim.no-external.js'),path.join(destination,'vendor/posthog.js'));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await copyAnalyticsSDK(path.join(root,'ocean-refined'));
