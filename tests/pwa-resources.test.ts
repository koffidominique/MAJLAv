import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const PUBLIC_DIR = 'public';

function read(file: string): string {
  return fs.readFileSync(file, 'utf8');
}

function publicFile(urlPath: string): string {
  return path.join(PUBLIC_DIR, urlPath.replace(/^\//, ''));
}

test('favicon.ico existe et contient un conteneur ICO valide', () => {
  const file = publicFile('/favicon.ico');
  assert.ok(fs.existsSync(file), `${file} manquant`);
  const buf = fs.readFileSync(file);
  assert.equal(buf.readUInt16LE(0), 0, 'reserved ICO incorrect');
  assert.equal(buf.readUInt16LE(2), 1, 'type ICO incorrect (attendu: icon)');
  assert.equal(buf.readUInt16LE(4), 1, 'nombre d\'images ICO incorrect');
  const dataSize = buf.readUInt32LE(14);
  const dataOffset = buf.readUInt32LE(18);
  assert.ok(dataOffset + dataSize <= buf.length, 'données ICO hors limites');
  assert.equal(buf.readUInt32BE(dataOffset), 0x89504e47, 'payload ICO: signature PNG attendue');
});

test('manifest.webmanifest: toutes les icônes existent dans public/', () => {
  const manifest = JSON.parse(read(path.join(PUBLIC_DIR, 'manifest.webmanifest')));
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0, 'icons absentes du manifest');
  for (const icon of manifest.icons as Array<{ src: string; sizes: string; purpose?: string }>) {
    assert.ok(fs.existsSync(publicFile(icon.src)), `icône manquante: ${icon.src}`);
  }
  const sizes = (manifest.icons as Array<{ sizes: string }>).map((icon) => icon.sizes);
  assert.ok(sizes.includes('192x192'), 'icône 192x192 absente');
  assert.ok(sizes.includes('512x512'), 'icône 512x512 absente');
  assert.ok(
    (manifest.icons as Array<{ purpose?: string }>).some((icon) => (icon.purpose ?? '').includes('maskable')),
    'icône maskable absente',
  );
});

test('sw.js STATIC_ASSETS: chaque ressource mise en cache existe dans public/', () => {
  const sw = read(path.join(PUBLIC_DIR, 'sw.js'));
  const match = sw.match(/const STATIC_ASSETS = \[([\s\S]*?)\]/);
  assert.ok(match, 'bloc STATIC_ASSETS introuvable dans sw.js');
  const assets = [...match[1]!.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
  assert.ok(assets.length > 0, 'STATIC_ASSETS vide');
  for (const asset of assets) {
    // résolu depuis public/ (fichiers statiques) ou la racine (/index.html généré par Vite)
    const resolved = fs.existsSync(publicFile(asset)) || fs.existsSync(asset.replace(/^\//, ''));
    assert.ok(resolved, `ressource sw manquante: ${asset}`);
  }
});

test('index.html: chaque ressource locale référencée existe', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:href|src|content)="([^"]+)"/g)].map((m) => m[1]!);
  const localRefs = refs.filter((ref) => ref.startsWith('/'));
  assert.ok(localRefs.length >= 4, `peu de ressources locales détectées: ${localRefs.length}`);
  for (const ref of localRefs) {
    // /src/... se résout depuis la racine du dépôt, le reste depuis public/
    const file = ref.startsWith('/src/') ? ref.slice(1) : publicFile(ref);
    assert.ok(fs.existsSync(file), `référence locale manquante: ${ref}`);
  }
});

test('index.html: og:image et twitter:image pointent vers une image existante', () => {
  const html = read('index.html');
  const og = html.match(/property="og:image" content="([^"]+)"/);
  const tw = html.match(/name="twitter:image" content="([^"]+)"/);
  assert.ok(og, 'og:image absent');
  assert.ok(tw, 'twitter:image absent');
  for (const url of [og[1]!, tw[1]!]) {
    const pathname = url.startsWith('http') ? new URL(url).pathname : url;
    assert.ok(fs.existsSync(publicFile(pathname)), `image sociale manquante: ${pathname}`);
  }
});
