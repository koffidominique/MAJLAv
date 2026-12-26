import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OWNER_TABS } from '../src/router/types';
import {
  OWNER_GUIDE_IDS,
  PRACTICAL_GUIDES,
  WEBMASTER_GUIDE_IDS,
  getPracticalGuide,
} from '../src/components/guide/practicalGuideContent';

const sorted = (values: readonly string[]) => [...values].sort();

test('every Owner route has one contextual practical guide', () => {
  assert.deepEqual(sorted(OWNER_GUIDE_IDS), sorted(OWNER_TABS));
  for (const id of OWNER_TABS) {
    assert.ok(PRACTICAL_GUIDES[id], `Missing guide for Owner route: ${id}`);
  }
});

test('every Webmaster module and onboarding have a practical guide', () => {
  const expectedWebmaster = [
    'webmaster-dashboard',
    'webmaster-clients',
    'webmaster-payments',
    'webmaster-support',
    'webmaster-audit',
    'webmaster-access',
    'webmaster-password',
    'webmaster-seasonal',
    'webmaster-catalog',
  ];
  assert.deepEqual(sorted(WEBMASTER_GUIDE_IDS), sorted(expectedWebmaster));
  assert.ok(PRACTICAL_GUIDES.onboarding, 'Missing onboarding guide');
  for (const id of WEBMASTER_GUIDE_IDS) {
    assert.ok(PRACTICAL_GUIDES[id], `Missing guide for Webmaster module: ${id}`);
  }
});

test('all guides contain usable step-by-step instructions', () => {
  for (const [id, guide] of Object.entries(PRACTICAL_GUIDES)) {
    assert.ok(guide.title.trim(), `Guide ${id} has no title`);
    assert.ok(guide.introduction.trim(), `Guide ${id} has no introduction`);
    assert.ok(guide.steps.length >= 3, `Guide ${id} must have at least three steps`);
    for (const [index, step] of guide.steps.entries()) {
      assert.ok(step.title.trim(), `Guide ${id}, step ${index + 1} has no title`);
      assert.ok(step.description.trim(), `Guide ${id}, step ${index + 1} has no instructions`);
    }
  }
});

test('guide lookup returns the requested contextual content', () => {
  assert.equal(getPracticalGuide('tickets').title, 'Tickets de lavage');
  assert.equal(getPracticalGuide('webmaster-payments').title, 'Abonnements et paiements');
});
