import assert from 'node:assert/strict';
import test from 'node:test';
import { captureSaveMapLayer } from '../src/utils/saveMapLayer';

const samples = [
  { id: 'west', lat: 25, lon: 66, value: 0, unit: '°C' },
  { id: 'east', lat: 25, lon: 67, value: 8, unit: '°C' },
];
const selection = {
  startDate: '2025-12-14',
  endDate: '2026-12-12',
  selectedVariable: 'temperature_2m_min',
  aggregationMode: 'min',
  activeLayerMode: 'canvas_sampling',
  geeTileUrl: null,
  gridResult: {
    status: 'ok',
    variable: 'temperature_2m_min',
    variable_name: 'Minimum Temperature',
    aggregation_mode: 'min',
    start_date: '2025-12-14',
    end_date: '2026-12-10',
    points: samples,
    stats: null,
  },
} as const;

test('saved canvas maps reuse both displayed samples and their effective date range', () => {
  assert.deepEqual(captureSaveMapLayer(selection, true), {
    map_layer: 'canvas_sampling',
    climate_grid: samples,
    aggregation_mode: 'min',
    start_date: '2025-12-14',
    end_date: '2026-12-10',
  });
});

test('saved Earth Engine maps use live tile dates even when no point samples are available', () => {
  const layer = captureSaveMapLayer({
    ...selection, activeLayerMode: 'gee_tiles', geeTileUrl: '/tiles/{z}/{x}/{y}',
    gridResult: { ...selection.gridResult, points: [] },
  }, true);
  assert.equal(layer.map_layer, 'gee_tiles');
  assert.equal(layer.climate_grid, undefined);
  assert.equal(layer.end_date, '2026-12-12');
  assert.equal(layer.aggregation_mode, 'min');
});

test('a different selection excludes the previous map surface and point samples', () => {
  const layer = captureSaveMapLayer(selection, false);
  assert.equal(layer.map_layer, undefined);
  assert.equal(layer.climate_grid, undefined);
});
