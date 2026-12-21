import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Procédures de migration (docs/MIGRATIONS.md) : validations statiques du
 * dépôt. Détecte les dérogations à la convention avant qu'elles n'atteignent
 * le live — un fichier mal nommé ou mal ordonné casserait l'application
 * chronologique et la restauration.
 */

const ROOT = new URL('..', import.meta.url).pathname;
const MIGRATIONS_DIR = join(ROOT, 'supabase', 'migrations');
const FILE_PATTERN = /^(\d{14})_([a-z0-9_]+)\.sql$/;

const files = readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith('.sql')).sort();

test('chaque migration respecte la convention YYYYMMDDHHMMSS_slug.sql', () => {
  assert.ok(files.length > 0, 'aucun fichier de migration trouvé');
  for (const name of files) {
    const match = name.match(FILE_PATTERN);
    assert.ok(match, `nom de migration non conforme : ${name} (attendu 14 chiffres_lowercase_slug.sql)`);
    const stamp = match[1]!;
    const month = Number(stamp.slice(4, 6));
    const day = Number(stamp.slice(6, 8));
    const hour = Number(stamp.slice(8, 10));
    const minute = Number(stamp.slice(10, 12));
    const second = Number(stamp.slice(12, 14));
    assert.ok(month >= 1 && month <= 12, `mois invalide dans ${name}`);
    assert.ok(day >= 1 && day <= 31, `jour invalide dans ${name}`);
    // secondes ≤ 60 : un fichier legacy appliqué (…190060) porte la seconde 60 —
    // il ne peut plus être renommé, la convention le tolère pour l'existant.
    assert.ok(hour <= 23 && minute <= 59 && second <= 60, `heure invalide dans ${name}`);
  }
});

test('les horodatages sont uniques (aucun doublon de version)', () => {
  const stamps = files.map((name) => name.match(FILE_PATTERN)![1]!);
  const seen = new Set<string>();
  for (const stamp of stamps) {
    assert.ok(!seen.has(stamp), `horodatage dupliqué : ${stamp}`);
    seen.add(stamp);
  }
});

test("l'ordre du système de fichiers est strictement chronologique", () => {
  const sorted = [...files].sort();
  assert.deepEqual(files, sorted, 'les fichiers ne sont pas dans lordre chronologique attendu');
  for (let i = 1; i < files.length; i += 1) {
    const previous = files[i - 1]!.match(FILE_PATTERN)![1]!;
    const current = files[i]!.match(FILE_PATTERN)![1]!;
    assert.ok(current > previous, `ordre non strict : ${files[i - 1]} puis ${files[i]}`);
  }
});

test('chaque migration est non vide et contient du SQL', () => {
  for (const name of files) {
    const path = join(MIGRATIONS_DIR, name);
    const size = statSync(path).size;
    assert.ok(size > 40, `fichier de migration vide ou quasi vide : ${name}`);
    const content = readFileSync(path, 'utf8');
    assert.match(
      content,
      /\b(create|alter|drop|insert|update|delete|grant|revoke|select|do)\b/i,
      `aucune instruction SQL reconnue dans ${name}`,
    );
  }
});

test('les migrations appliquées doivent rester idempotentes quand cest possible', () => {
  // Les rejeux sur un live partiel sont fréquents (découpages, drift) :
  // tout fichier créant un objet doit le faire de façon répétable.
  const objectCreators = files.filter((name) => {
    const content = readFileSync(join(MIGRATIONS_DIR, name), 'utf8');
    return /\bcreate (table|policy|function|index|trigger)\b/i.test(content);
  });
  assert.ok(objectCreators.length > 0);
  for (const name of objectCreators) {
    const content = readFileSync(join(MIGRATIONS_DIR, name), 'utf8');
    const hasGuard = /if not exists|create or replace|drop (table|policy|function|index|trigger) if exists|on conflict do nothing/i.test(content);
    assert.ok(hasGuard, `${name} crée des objets sans garde idempotente (if not exists / create or replace / drop if exists)`);
  }
});

test('les fichiers legacy de restauration existent encore', () => {
  for (const legacy of ['schema.sql', 'p1_schema.sql', 'p2_schema.sql', 'p1_advanced_schema.sql']) {
    const path = join(ROOT, 'supabase', legacy);
    assert.ok(statSync(path).isFile(), `fichier legacy manquant : supabase/${legacy}`);
  }
});

test('la procédure canonique est documentée', () => {
  const doc = readFileSync(join(ROOT, 'docs', 'MIGRATIONS.md'), 'utf8');
  assert.match(doc, /checklist post-application/i, 'docs/MIGRATIONS.md doit documenter la checklist post-application');
  assert.match(doc, /p2_storage_rls/, 'docs/MIGRATIONS.md doit référencer lincident de drift storage');
  assert.match(doc, /create_migration/, 'docs/MIGRATIONS.md doit documenter loutil dapplication');
});

test('la migration de durcissement search_path place pg_temp en dernier', () => {
  const sql = readFileSync(join(MIGRATIONS_DIR, '20261221120000_p0_lock_security_definer_search_path.sql'), 'utf8');
  assert.match(sql, /to_regprocedure\(/i, 'chaque alter function doit rester gardé par to_regprocedure');
  assert.match(sql, /public\.process_mobile_money_webhook\(text, text, text, jsonb\)/i);
  assert.match(sql, /public, extensions, pg_catalog, pg_temp/i);
  assert.doesNotMatch(sql, /pg_temp\s*,/i, 'pg_temp ne doit jamais précéder un autre schéma');
});
