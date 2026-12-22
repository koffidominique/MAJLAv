import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';

const readSource = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const lazyImport = (source: string, component: string): boolean =>
  new RegExp(`const ${component} = lazy\\(\\(\\) => import\\('\\./${component}'\\)`).test(source);

const staticValueImport = (source: string, component: string): boolean =>
  new RegExp(`import [^t][^;]* from ['"]\\./?${component}['"]`).test(source);

test('critical owner tabs are lazily loaded in the owner renderer', () => {
  const renderer = readSource('src/components/OwnerPageRenderer.tsx');
  for (const component of ['TicketsView', 'FinanceP1View', 'ReportsView']) {
    assert.ok(lazyImport(renderer, component), `${component} should be a lazy import`);
    assert.match(renderer, new RegExp(`<${component}`), `${component} should be rendered`);
  }
});

test('critical owner tabs are not statically imported by App or OwnerShell', () => {
  for (const component of ['TicketsView', 'FinanceP1View', 'ReportsView']) {
    const app = readSource('src/App.tsx');
    const shell = readSource('src/components/OwnerShell.tsx');
    assert.ok(!staticValueImport(app, component), `App.tsx must not statically import ${component}`);
    assert.ok(!staticValueImport(shell, component), `OwnerShell.tsx must not statically import ${component}`);
  }
});

test('critical owner tabs are registered in the router', () => {
  const types = readSource('src/router/types.ts');
  for (const tab of ['tickets', 'finance', 'reports']) {
    assert.match(types, new RegExp(`'${tab}'`), `${tab} should be an owner tab`);
  }
});