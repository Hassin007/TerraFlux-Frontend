import type { ClimateGridResult, FigureRequest, LayerMode } from '../types';

interface SaveMapLayerSelection {
  startDate: string;
  endDate: string;
  selectedVariable: string;
  aggregationMode: NonNullable<FigureRequest['aggregation_mode']>;
  activeLayerMode: LayerMode;
  geeTileUrl: string | null;
  gridResult: ClimateGridResult;
}

export function captureSaveMapLayer(state: SaveMapLayerSelection, matchesSelection: boolean) {
  const { gridResult, activeLayerMode } = state;
  const hasSamples = matchesSelection && gridResult.variable === state.selectedVariable && gridResult.points.length >= 2;
  const mapLayer: FigureRequest['map_layer'] = matchesSelection && activeLayerMode === 'gee_tiles' && state.geeTileUrl
    ? 'gee_tiles'
    : activeLayerMode === 'canvas_sampling' && hasSamples ? 'canvas_sampling' : undefined;
  const useGridDates = mapLayer === 'canvas_sampling';
  return {
    map_layer: mapLayer,
    start_date: useGridDates ? gridResult.start_date : state.startDate,
    end_date: useGridDates ? gridResult.end_date : state.endDate,
    aggregation_mode: (useGridDates ? gridResult.aggregation_mode : undefined) ?? state.aggregationMode,
    climate_grid: mapLayer !== 'gee_tiles' && hasSamples ? gridResult.points : undefined,
  };
}
