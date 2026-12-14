import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatClimateTooltipValue } from '../src/utils/colormaps';

test('climate tooltip values show at most two decimal places', () => {
  assert.equal(formatClimateTooltipValue(786.3147191861088), '786.31');
  assert.equal(formatClimateTooltipValue(786.316), '786.32');
  assert.equal(formatClimateTooltipValue(786.3), '786.3');
  assert.equal(formatClimateTooltipValue(786), '786');
});
