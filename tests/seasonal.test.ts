import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHRISTMAS_ANIMATION_YEAR,
  getChristmasAnimationEnd,
  isChristmasAnimationActive,
} from '../src/lib/seasonal';

test('Christmas animation is active from December 1 through December 26, 2026', () => {
  assert.equal(isChristmasAnimationActive(new Date(2026, 10, 30, 23, 59)), false);
  assert.equal(isChristmasAnimationActive(new Date(2026, 11, 1, 0, 0)), true);
  assert.equal(isChristmasAnimationActive(new Date(2026, 11, 26, 23, 59, 59)), true);
  assert.equal(isChristmasAnimationActive(new Date(2026, 11, 27, 0, 0)), false);
  assert.equal(isChristmasAnimationActive(new Date(2027, 11, 25)), false);
});

test('Christmas animation expires at local midnight on December 27, 2026', () => {
  const end = getChristmasAnimationEnd();
  assert.equal(end.getFullYear(), CHRISTMAS_ANIMATION_YEAR);
  assert.equal(end.getMonth(), 11);
  assert.equal(end.getDate(), 27);
  assert.equal(end.getHours(), 0);
});
