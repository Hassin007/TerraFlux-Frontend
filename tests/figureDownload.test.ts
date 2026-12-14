import assert from 'node:assert/strict';
import { test } from 'node:test';
import { figureDownloadName, filenameFromDisposition } from '../src/utils/figureDownload';

test('figure downloads prefer the UTF-8 filename returned by the server', () => {
  const name = 'TerraFlux_दिल्ली_東京_anomaly_2023_2024.pdf';
  const header = "attachment; filename=\"figure.pdf\"; filename*=UTF-8''" + encodeURIComponent(name);
  assert.equal(filenameFromDisposition(header, 'default.pdf'), name);
});

test('figure downloads retain the ordinary filename when extended metadata is invalid or absent', () => {
  assert.equal(
    filenameFromDisposition("attachment; filename=\"Legacy figure.pdf\"; filename*=UTF-8''%XX", 'default.pdf'),
    'Legacy figure.pdf',
  );
  assert.equal(filenameFromDisposition('attachment; filename=chart.pdf; size=200', 'default.pdf'), 'chart.pdf');
  assert.equal(filenameFromDisposition(null, 'default.pdf'), 'default.pdf');
});

test('local PNG fallbacks retain place names and remove separators', () => {
  assert.equal(
    figureDownloadName({
      region_name: 'दिल्ली/東京', figure_type: 'spatial_map', variable: 'temperature_2m_mean',
      start_year: 2023, end_year: 2024, preset: 'presentation_16_9', theme: 'publication_light',
    }, 'png'),
    'TerraFlux_दिल्ली_東京_spatial_map.png',
  );
});
