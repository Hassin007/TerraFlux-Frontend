import { create } from 'zustand';
import { ClimateGridResult, ClimateSamplePoint, ColorStop, RegionCandidate, LayerMode, RainfallScaleMode } from '../types';
import { fetchClimateGridData, fetchGeeTileUrl } from '../api/climateApi';
import { useMapStore } from './useMapStore';

export const VARIABLE_NAMES: Record<string, string> = {
  temperature_2m_mean: 'Mean Temperature',
  temperature_2m_max: 'Maximum Temperature',
  temperature_2m_min: 'Minimum Temperature',
  precipitation_sum: 'Total Precipitation',
  wind_speed_10m_max: 'Maximum Wind Speed',
  relative_humidity_2m_mean: 'Relative Humidity',
  snow_depth_max: 'Snow Depth',
  soil_moisture_0_to_7cm_mean: 'Soil Moisture',
  wind_gusts_10m_max: 'Wind Gusts',
  cloud_cover_mean: 'Cloud Cover',
  surface_solar_radiation: 'Surface Solar Radiation',
  shortwave_radiation_sum: 'Solar Sunshine',
  snowfall_sum: 'Total Snowfall',
  soil_moisture_0_to_7cm: 'Soil Moisture',
  et0_fao_evapotranspiration: 'Evapotranspiration',
  pressure_msl_mean: 'Sea-Level Pressure',
};

// Helper: Calculate default 1-year historical window from current date
export function getDefaultDateRange(): { start: string; end: string } {
  const now = new Date();
  const end = now.toISOString().split('T')[0];
  const past = new Date(now);
  past.setFullYear(past.getFullYear() - 1);
  const start = past.toISOString().split('T')[0];
  return { start, end };
}

const defaultDates = getDefaultDateRange();

export function computeRainfallBounds(
  mode: RainfallScaleMode,
  customMin: number,
  customMax: number,
  startDate: string,
  endDate: string,
  points: ClimateSamplePoint[] = []
): { min: number; max: number; label: string } {
  if (mode === 'auto' && points && points.length > 0) {
    const vals = points
      .map((p) => p.value)
      .filter(Number.isFinite);
    if (vals.length > 0) {
      let min = Math.floor(Math.min(...vals));
      let max = Math.ceil(Math.max(...vals));
      if (min === max) max = min + 50;
      return { min, max, label: `${min} ───── ${max} mm (Auto)` };
    }
  }

  if (mode === 'custom') {
    const min = isNaN(customMin) ? 0 : customMin;
    let max = isNaN(customMax) ? 800 : customMax;
    if (max <= min) max = min + 50;
    return { min, max, label: `${min}–${max} mm (Custom)` };
  }

  // Standard mode: adaptive to time-window duration
  const q = new Date(startDate).getTime();
  const c = new Date(endDate).getTime();
  const days = Math.abs(c - q) / (1000 * 60 * 60 * 24);

  if (days <= 45) {
    return { min: 0, max: 400, label: '0–400 mm (Monthly)' };
  }
  if (days <= 180) {
    return { min: 0, max: 1000, label: '0–1,000 mm (Seasonal)' };
  }
  return { min: 0, max: 2500, label: '0–2,500 mm (Annual)' };
}

interface ClimateState {
  selectedVariable: string;
  aggregationMode: 'mean' | 'max' | 'min';
  rainfallScaleMode: RainfallScaleMode;
  rainfallCustomMin: number;
  rainfallCustomMax: number;
  appliedRainfallBounds: { min: number; max: number; label: string } | null;
  startDate: string;
  endDate: string;
  gridSize: number; // 4 to 16
  showRasterLayer: boolean;
  showPointGrid: boolean;
  activeLayerMode: LayerMode;
  geeTileUrl: string | null;
  geeTileColorStops: ColorStop[] | null;
  isTileLoading: boolean;
  gridResult: ClimateGridResult;
  hoveredPoint: ClimateSamplePoint | null;
  isLoadingClimate: boolean;
  climateError: string | null;

  setSelectedVariable: (variable: string) => void;
  setAggregationMode: (mode: 'mean' | 'max' | 'min') => void;
  setRainfallScaleMode: (mode: RainfallScaleMode) => void;
  setRainfallCustomRange: (min: number, max: number) => void;
  applyRainfallScale: () => Promise<void>;
  setDateRange: (start: string, end: string) => void;
  setGridSize: (size: number) => void;
  setShowRasterLayer: (show: boolean) => void;
  setShowPointGrid: (show: boolean) => void;
  setHoveredPoint: (pt: ClimateSamplePoint | null) => void;
  executeSampling: (targetCandidate?: RegionCandidate | null) => Promise<void>;
  resetGrid: () => void;
}

const emptyGridResult: ClimateGridResult = {
  status: 'ok',
  variable: 'temperature_2m_mean',
  variable_name: 'Mean Temperature',
  aggregation_mode: 'mean',
  start_date: defaultDates.start,
  end_date: defaultDates.end,
  points: [],
  stats: null,
};

let samplingRequest: AbortController | undefined;
let tileRequest: AbortController | undefined;

function climateSelection(state: ClimateState, region: RegionCandidate) {
  return {
    region_name: region.short_name || region.display_name,
    country_code: region.country_code_3 || region.country_code_2 || 'WLD',
    admin_level: useMapStore.getState().adminLevel ?? region.admin_level_hint ?? 1,
    osm_id: region.osm_id,
    osm_type: region.osm_type,
    parent_chain: region.parent_chain || [],
    variable: state.selectedVariable,
    start_date: state.startDate,
    end_date: state.endDate,
    aggregation_mode: state.aggregationMode,
  };
}

export const useClimateStore = create<ClimateState>((set, get) => ({
  selectedVariable: 'temperature_2m_mean',
  aggregationMode: 'mean',
  rainfallScaleMode: 'standard',
  rainfallCustomMin: 0,
  rainfallCustomMax: 800,
  appliedRainfallBounds: null,
  startDate: defaultDates.start,
  endDate: defaultDates.end,
  gridSize: 8,
  showRasterLayer: true,
  showPointGrid: true,
  activeLayerMode: 'none',
  geeTileUrl: null,
  geeTileColorStops: null,
  isTileLoading: false,
  gridResult: emptyGridResult,
  hoveredPoint: null,
  isLoadingClimate: false,
  climateError: null,

  setSelectedVariable: (variable) => {
    if (get().selectedVariable !== variable) get().resetGrid();
    set({ selectedVariable: variable });
  },
  setAggregationMode: (mode) => {
    if (get().aggregationMode !== mode) get().resetGrid();
    set({ aggregationMode: mode });
  },
  setRainfallScaleMode: (mode) => set({ rainfallScaleMode: mode }),
  setRainfallCustomRange: (min, max) =>
    set({ rainfallCustomMin: min, rainfallCustomMax: max }),

  setDateRange: (start, end) => {
    if (get().startDate !== start || get().endDate !== end) get().resetGrid();
    set({ startDate: start, endDate: end });
  },
  setGridSize: (size) => {
    if (get().gridSize !== size) get().resetGrid();
    set({ gridSize: size });
  },
  setShowRasterLayer: (show) => set({ showRasterLayer: show }),
  setShowPointGrid: (show) => set({ showPointGrid: show }),
  setHoveredPoint: (pt) => set({ hoveredPoint: pt }),

  resetGrid: () => {
    samplingRequest?.abort();
    tileRequest?.abort();
    set({
      gridResult: emptyGridResult,
      geeTileUrl: null,
      geeTileColorStops: null,
      activeLayerMode: 'none',
      isTileLoading: false,
      isLoadingClimate: false,
      climateError: null,
      appliedRainfallBounds: null,
      hoveredPoint: null,
    });
  },

  applyRainfallScale: async () => {
    const state = get();
    const { selectedRegion, activeRegion } = useMapStore.getState();
    const region = selectedRegion || activeRegion;
    if (!region || state.selectedVariable !== 'precipitation_sum') return;

    const bounds = computeRainfallBounds(
      state.rainfallScaleMode,
      state.rainfallCustomMin,
      state.rainfallCustomMax,
      state.startDate,
      state.endDate,
      state.gridResult.points,
    );

    tileRequest?.abort();
    const controller = new AbortController();
    tileRequest = controller;
    set({ isTileLoading: true });
    try {
      const tile = await fetchGeeTileUrl({
        ...climateSelection(state, region),
        vis_min: bounds.min,
        vis_max: bounds.max,
      }, controller.signal);

      if (!controller.signal.aborted && tile.status === 'ok' && tile.tile_url) {
        set({
          geeTileUrl: tile.tile_url, geeTileColorStops: tile.color_stops ?? null,
          activeLayerMode: 'gee_tiles', appliedRainfallBounds: bounds,
        });
      }
    } catch (error) {
      if (!controller.signal.aborted) console.warn('[climate] Rainfall tile update failed:', error);
    } finally {
      if (!controller.signal.aborted) {
        set((current) => ({
          isTileLoading: false,
          ...(current.geeTileUrl ? {} : { appliedRainfallBounds: bounds }),
        }));
      }
    }
  },

  executeSampling: async (targetCandidate) => {
    const state = get();
    const { selectedRegion, activeRegion } = useMapStore.getState();
    const region = targetCandidate || selectedRegion || activeRegion;
    if (!region) return;

    get().resetGrid();
    const sampleController = new AbortController();
    const tileController = new AbortController();
    samplingRequest = sampleController;
    tileRequest = tileController;

    const selection = climateSelection(state, region);
    const rainfall = selection.variable === 'precipitation_sum';
    const bounds = rainfall ? computeRainfallBounds(
      state.rainfallScaleMode,
      state.rainfallCustomMin,
      state.rainfallCustomMax,
      selection.start_date,
      selection.end_date,
    ) : null;

    set({
      gridResult: {
        ...emptyGridResult,
        region_name: selection.region_name,
        variable: selection.variable,
        aggregation_mode: selection.aggregation_mode,
        start_date: selection.start_date,
        end_date: selection.end_date,
        variable_name: VARIABLE_NAMES[selection.variable] || selection.variable,
      },
      isLoadingClimate: true,
      isTileLoading: true,
      appliedRainfallBounds: bounds,
    });

    const loadTiles = async () => {
      try {
        const tile = await fetchGeeTileUrl({
          ...selection,
          vis_min: bounds?.min,
          vis_max: bounds?.max,
        }, tileController.signal);

        if (!tileController.signal.aborted && tile.status === 'ok' && tile.tile_url) {
          set({
            geeTileUrl: tile.tile_url, geeTileColorStops: tile.color_stops ?? null,
            activeLayerMode: 'gee_tiles', appliedRainfallBounds: bounds,
          });
        }
      } catch (error) {
        if (!tileController.signal.aborted) console.info('[climate] Earth Engine tiles unavailable:', error);
      } finally {
        if (!tileController.signal.aborted) set({ isTileLoading: false });
      }
    };

    const loadSamples = async () => {
      try {
        const response = await fetchClimateGridData({
          ...selection,
          clip: true,
          grid_size: state.gridSize,
        }, sampleController.signal);

        if (sampleController.signal.aborted) return;
        if (response.status !== 'ok' || !response.points?.length || !response.stats) {
          throw new Error('No usable climate samples for this selection.');
        }

        set((current) => ({
          gridResult: {
            status: 'ok',
            region_name: response.region_name,
            variable: response.variable,
            variable_name: VARIABLE_NAMES[response.variable] || response.variable,
            aggregation_mode: response.aggregation_mode || selection.aggregation_mode,
            start_date: response.start_date,
            end_date: response.end_date,
            points: response.points,
            stats: response.stats,
            notice: response.notice,
          },
          appliedRainfallBounds: rainfall && !current.geeTileUrl ? computeRainfallBounds(
            current.rainfallScaleMode,
            current.rainfallCustomMin,
            current.rainfallCustomMax,
            selection.start_date,
            selection.end_date,
            response.points,
          ) : current.appliedRainfallBounds,
          activeLayerMode: current.geeTileUrl ? 'gee_tiles' : 'canvas_sampling',
        }));
      } catch (error) {
        if (!sampleController.signal.aborted) {
          console.warn('[climate] Climate sampling failed:', error);
          set({ climateError: 'Climate points and summary statistics are unavailable.' });
        }
      } finally {
        if (!sampleController.signal.aborted) set({ isLoadingClimate: false });
      }
    };

    await Promise.all([loadTiles(), loadSamples()]);
  },
}));

useMapStore.subscribe((current, previous) => {
  if (current.selectedRegion !== previous.selectedRegion || current.adminLevel !== previous.adminLevel) {
    useClimateStore.getState().resetGrid();
  }
});
