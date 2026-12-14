import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
const read = (file) => readFileSync(new URL(file, dist), 'utf8');
const manifest = JSON.parse(read('.vite/manifest.json'));
const html = read('index.html');

function staticAssets(entry) {
  const assets = new Set();
  const visited = new Set();
  function visit(key) {
    if (visited.has(key)) return;
    visited.add(key);
    const chunk = manifest[key];
    assets.add(chunk.file);
    for (const css of chunk.css ?? []) assets.add(css);
    for (const dependency of chunk.imports ?? []) visit(dependency);
  }
  visit(entry);
  return assets;
}

const entry = Object.keys(manifest).find((key) => manifest[key].isEntry);
const workspace = 'src/components/app/AppWorkspaceView.tsx';
assert(entry, 'The production entry must exist in the manifest');
assert(manifest[workspace]?.isDynamicEntry, 'The workspace must be a dynamic entry');

const isMapLibreAsset = (file) =>
  file.includes('vendor-maplibre') || (file.endsWith('.css') && read(file).includes('.maplibregl-map{'));
const mapAssets = [...staticAssets(workspace)].filter(isMapLibreAsset);
assert(mapAssets.some((file) => file.endsWith('.js')), 'Expected MapLibre JavaScript in the workspace');
assert(mapAssets.some((file) => file.endsWith('.css')), 'Expected MapLibre CSS in the workspace');

assert.deepEqual([...staticAssets(entry)].filter(isMapLibreAsset), [], 'Public entry imports MapLibre');
for (const file of mapAssets) {
  assert(!html.includes(file), `Public HTML references ${file}`);
}
console.log(`MapLibre is deferred: ${mapAssets.join(', ')}`);
