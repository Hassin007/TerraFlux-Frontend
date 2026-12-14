import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { test } from 'node:test';
import type { PreviewResponse } from '../src/api/figureApi';
import type { FigureRequest } from '../src/types';
import { createFigurePreview } from '../src/utils/figurePreview';

function request(region: string): FigureRequest {
  return {
    region_name: region, figure_type: 'anomaly', variable: 'temperature_2m_mean',
    start_year: 2023, end_year: 2024, preset: 'presentation_16_9', theme: 'publication_light',
  };
}

function fixture() {
  const requests: {
    region: string;
    signal: AbortSignal;
    resolve: (result: PreviewResponse) => void;
    reject: (error: Error) => void;
  }[] = [];
  const preview = createFigurePreview((selection, signal) => new Promise((resolve, reject) => {
    requests.push({ region: selection.region_name, signal, resolve, reject });
  }), 0);
  const states: { image: string | null; loading: boolean; error: string | null }[] = [];
  const update = (state: typeof states[number]) => states.push(state);
  const finish = (index: number, image: string) => {
    requests[index].resolve({ status: 'success', image_base64: image, metadata: null });
  };
  return { preview, requests, states, update, finish };
}

test('a newer selection clears the export fallback and ignores the older response', async () => {
  const { preview, requests, states, update, finish } = fixture();
  preview.schedule(request('Original'), update);
  await wait(0);
  finish(0, 'original-image');
  await Promise.resolve();
  assert.equal(states.at(-1)?.image, 'original-image');

  preview.schedule(request('Older'), update);
  assert.deepEqual(states.at(-1), { image: null, loading: true, error: null });
  await wait(0);
  preview.schedule(request('Current'), update);
  await wait(0);
  assert.deepEqual(requests.map(({ region }) => region), ['Original', 'Older', 'Current']);
  assert.equal(requests[1].signal.aborted, true);
  finish(2, 'current-image');
  await Promise.resolve();
  finish(1, 'late-image');
  await Promise.resolve();

  assert.deepEqual(states.at(-1), { image: 'current-image', loading: false, error: null });
});

test('a canceled or superseded preview cannot publish a late error', async () => {
  const { preview, requests, states, update, finish } = fixture();
  preview.schedule(request('Older'), update);
  await wait(0);
  preview.schedule(request('Current'), update);
  await wait(0);
  const pending = states.length;
  requests[0].reject(new Error('Old request failed'));
  await Promise.resolve();
  assert.equal(states.length, pending);

  preview.cancel();
  assert.equal(requests[1].signal.aborted, true);
  finish(1, 'closed-dialog-image');
  await Promise.resolve();
  assert.equal(states.length, pending);
});

test('a failed current preview leaves no image for an export fallback', async () => {
  const { preview, requests, states, update } = fixture();
  preview.schedule(request('Current'), update);
  await wait(0);
  requests[0].reject(new Error('Preview unavailable'));
  await Promise.resolve();

  assert.deepEqual(states.at(-1), { image: null, loading: false, error: 'Preview unavailable' });
});
