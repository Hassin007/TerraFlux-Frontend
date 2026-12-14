import type { FigureRequest } from '../types';

export function figureDownloadName(request: FigureRequest, format: string): string {
  const cleanPart = (value: string, fallback: string) =>
    value.normalize('NFC').replace(/[^\p{L}\p{N}\p{M}_-]/gu, '_').replace(/^[_-]+|[_-]+$/g, '') || fallback;
  return 'TerraFlux_' + cleanPart(request.region_name, 'Region') + '_' +
    cleanPart(request.figure_type, 'figure') + '.' + format;
}

export function filenameFromDisposition(header: string | null, fallback: string): string {
  const extended = header?.match(/(?:^|;)\s*filename\*\s*=\s*UTF-8'[^']*'([^;\s]+)/i)?.[1];
  const plain = header?.match(/(?:^|;)\s*filename\s*=\s*(?:"([^"]+)"|([^;]+))/i);
  let filename = plain?.[1] ?? plain?.[2] ?? fallback;
  if (extended) {
    try {
      filename = decodeURIComponent(extended);
    } catch {
      // Keep the ordinary filename when the extended value is malformed.
    }
  }
  return filename.trim().replace(/[/\\\u0000-\u001f\u007f]/g, '_') || fallback;
}
