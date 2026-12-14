import { useEffect, useState } from 'react';
import { authenticatedFetch } from '../api/client';

export function useAgentFigure(path?: string) {
  const [image, setImage] = useState<{ path: string; url?: string; error?: true }>();

  useEffect(() => {
    if (!path || path === 'generated-chart-active') return;
    if (!path.startsWith('/api/agent/files/')) {
      setImage(path.startsWith('https://') ? { path, url: path } : { path, error: true });
      return;
    }

    const request = new AbortController();
    let blobUrl: string | undefined;
    void authenticatedFetch(path, { signal: request.signal }).then(async (response) => {
      if (!response.ok) throw new Error('Figure is unavailable.');
      const blob = await response.blob();
      if (request.signal.aborted) return;
      blobUrl = URL.createObjectURL(blob);
      setImage({ path, url: blobUrl });
    }).catch(() => {
      if (!request.signal.aborted) setImage({ path, error: true });
    });
    return () => {
      request.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [path]);

  return image?.path === path ? image : undefined;
}
