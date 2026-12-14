import type { PreviewResponse } from '../api/figureApi';
import type { FigureRequest } from '../types';

type PreviewState = {
  image: string | null;
  loading: boolean;
  error: string | null;
};

export function createFigurePreview(
  load: (request: FigureRequest, signal: AbortSignal) => Promise<PreviewResponse>,
  delay = 300,
) {
  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
    controller?.abort();
  }

  function schedule(request: FigureRequest, update: (preview: PreviewState) => void) {
    cancel();
    const hasRegion = Boolean(request.region_name.trim());
    update({ image: null, loading: hasRegion, error: null });
    if (!hasRegion) return;

    const current = new AbortController();
    controller = current;
    timer = setTimeout(async () => {
      try {
        const result = await load(request, current.signal);
        if (current.signal.aborted) return;
        if (result.status !== 'success' || !result.image_base64) {
          throw new Error('The server did not return a preview image.');
        }
        update({ image: result.image_base64, loading: false, error: null });
      } catch (error) {
        if (!current.signal.aborted) {
          update({
            image: null,
            loading: false,
            error: error instanceof Error ? error.message : 'Server preview failed.',
          });
        }
      }
    }, delay);
  }

  return { cancel, schedule };
}
