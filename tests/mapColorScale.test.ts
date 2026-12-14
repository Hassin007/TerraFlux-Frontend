import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getColorForValue,
  getDisplayedColormap,
  getMapColorScale,
} from '../src/utils/colormaps';

test('minimum temperature exports use the live map colors and legend ticks', () => {
  const colormap = getDisplayedColormap('temperature_2m_min');
  const scale = getMapColorScale(colormap);

  assert.equal(scale.unit, '°C');
  assert.deepEqual(scale.stops.filter((stop) => stop.show_tick).map((stop) => stop.value), [-15, -2, 10, 21, 35]);
  assert.equal(scale.stops.find((stop) => stop.value === 10)?.color, '#84cc16');
  assert.equal(getColorForValue(10, colormap), '#84cc16');
});

test('custom rainfall scales keep their exact bounds and color stops', () => {
  const colormap = getDisplayedColormap('precipitation_sum', { min: 20.25, max: 21.75 });
  const scale = getMapColorScale(colormap);

  assert.equal(scale.stops[0].value, 20.25);
  assert.equal(scale.stops.at(-1)?.value, 21.75);
  assert.equal(new Set(scale.stops.map((stop) => stop.value)).size, scale.stops.length);
  assert.equal(getColorForValue(20.25, colormap), scale.stops[0].color);
});

test('the Earth Engine legend and export use the palette returned for the tile', () => {
  const colormap = getDisplayedColormap('precipitation_sum', { min: 0, max: 400 }, [
    { value: 20, color: '#112233' },
    { value: 120.5, color: '#556677' },
    { value: 221, color: '#aabbcc' },
  ]);

  assert.equal(getColorForValue(120.5, colormap), '#556677');
  assert.deepEqual(getMapColorScale(colormap).stops, [
    { value: 20, color: '#112233', label: '20', show_tick: true },
    { value: 120.5, color: '#556677', label: '120.5', show_tick: true },
    { value: 221, color: '#aabbcc', label: '221', show_tick: true },
  ]);
});
