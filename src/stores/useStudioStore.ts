// ── TerraFlux Scientific Figure Studio Store ──────────────────────────────

import { create } from 'zustand';
import {
  FigureRequest,
  FigureTypeKey,
  AspectRatioPresetKey,
  VisualThemeKey,
  FigureCatalog,
  RainfallScaleMode,
} from '../types';
import { useMapStore } from './useMapStore';
import { useClimateStore, computeRainfallBounds } from './useClimateStore';
import { previewFigure, fetchFigureCatalog } from '../api/figureApi';
import { createFigurePreview } from '../utils/figurePreview';
import { getDisplayedColormap, getMapColorScale } from '../utils/colormaps';
import { captureSaveMapLayer } from '../utils/saveMapLayer';

interface StudioState {
  isStudioOpen: boolean;
  isSaveMapOpen: boolean;
  request: FigureRequest;
  saveMapRequest: FigureRequest;
  previewBase64: string | null;
  saveMapPreviewBase64: string | null;
  isLoadingPreview: boolean;
  isLoadingSaveMapPreview: boolean;
  previewError: string | null;
  saveMapPreviewError: string | null;
  isExporting: boolean;
  exportStatusMessage: string | null;
  catalog: FigureCatalog | null;

  openStudio: (initialOverrides?: Partial<FigureRequest>) => Promise<void>;
  closeStudio: () => void;
  openSaveMapModal: (initialOverrides?: Partial<FigureRequest>) => Promise<void>;
  closeSaveMapModal: () => void;
  fetchPreview: () => Promise<void>;
  fetchSaveMapPreview: () => Promise<void>;
  loadCatalog: () => Promise<void>;
  setFigureType: (type: FigureTypeKey | string) => void;
  setVariable: (variable: string) => void;
  setYearRange: (startYear: number, endYear: number) => void;
  setBaselinePeriod: (baseline: string) => void;
  setPreset: (preset: AspectRatioPresetKey | string) => void;
  setSaveMapPreset: (preset: AspectRatioPresetKey | string) => void;
  setTheme: (theme: VisualThemeKey | string) => void;
  setSaveMapTheme: (theme: VisualThemeKey | string) => void;
  setSaveMapRainfallScale: (mode: RainfallScaleMode, min?: number, max?: number) => void;
  setDpi: (dpi: number) => void;
  setFormat: (format: 'png' | 'svg' | 'pdf' | string) => void;
  setExporting: (exporting: boolean, message?: string | null) => void;
}

const defaultChartRequest: FigureRequest = {
  figure_type: 'anomaly',
  region_name: '',
  country_code: '',
  admin_level: 0,
  variable: 'temperature_2m_mean',
  start_year: 2020,
  end_year: 2026,
  baseline_period: '1991-2020',
  preset: 'presentation_16_9',
  theme: 'publication_light',
  format: 'png',
  dpi: 300,
};

const defaultSaveMapRequest: FigureRequest = {
  figure_type: 'spatial_map',
  region_name: '',
  country_code: '',
  admin_level: 0,
  variable: 'temperature_2m_mean',
  start_year: 2020,
  end_year: 2026,
  baseline_period: '1991-2020',
  preset: 'presentation_16_9',
  theme: 'publication_light',
  format: 'png',
  dpi: 300,
};

const chartPreview = createFigurePreview(previewFigure);
const saveMapPreview = createFigurePreview(previewFigure);

export const useStudioStore = create<StudioState>((set, get) => ({
  isStudioOpen: false,
  isSaveMapOpen: false,
  request: defaultChartRequest,
  saveMapRequest: defaultSaveMapRequest,
  previewBase64: null,
  saveMapPreviewBase64: null,
  isLoadingPreview: false,
  isLoadingSaveMapPreview: false,
  previewError: null,
  saveMapPreviewError: null,
  isExporting: false,
  exportStatusMessage: null,
  catalog: null,

  openStudio: async (overrides) => {
    get().closeSaveMapModal();
    chartPreview.cancel();
    const mapState = useMapStore.getState();
    const climateState = useClimateStore.getState();
    const region = mapState.selectedRegion || mapState.activeRegion;

    if (!region && !overrides?.region_name) {
      set({
        isStudioOpen: true,
        isSaveMapOpen: false,
        previewBase64: null,
        previewError: null,
        isLoadingPreview: false,
        request: {
          ...get().request,
          region_name: '',
          figure_type: (overrides?.figure_type as string) || 'anomaly',
          variable: climateState.selectedVariable || 'temperature_2m_mean',
          ...(overrides || {}),
        },
      });
      return;
    }

    const locName = (overrides?.region_name as string) || (region ? (region.short_name || (region.display_name || '').split(',')[0].trim()) : '');
    const cc = (overrides?.country_code as string) || (region ? (region.country_code_3 || region.country_code_2 || 'WLD') : 'WLD');
    const admLevel = overrides?.admin_level !== undefined ? (overrides.admin_level as number) : (region ? (region.admin_level_hint ?? 0) : 0);
    const curVar = overrides?.variable || climateState.selectedVariable || 'temperature_2m_mean';

    let sYear = climateState.startDate ? parseInt(climateState.startDate.split('-')[0]) : 2020;
    let eYear = climateState.endDate ? parseInt(climateState.endDate.split('-')[0]) : 2026;
    if (isNaN(sYear)) sYear = 2020;
    if (isNaN(eYear)) eYear = 2026;
    // For multi-year anomaly/trend charts, ensure at least a 3-year window if single year is selected
    if (eYear <= sYear) {
      sYear = Math.max(1940, eYear - 3);
    }

    const newRequest: FigureRequest = {
      ...get().request,
      figure_type: (overrides?.figure_type as string) || 'anomaly',
      region_name: locName,
      country_code: cc,
      admin_level: admLevel,
      osm_id: region ? (region.osm_id || null) : null,
      osm_type: region ? (region.osm_type || null) : null,
      parent_chain: region ? (region.parent_chain || []) : [],
      latitude: region ? region.lat : (overrides?.latitude ?? 0),
      longitude: region ? region.lon : (overrides?.longitude ?? 0),
      variable: curVar,
      start_year: sYear,
      end_year: eYear,
      start_date: climateState.startDate,
      end_date: climateState.endDate,
      ...(overrides || {}),
    };

    set({ isStudioOpen: true, isSaveMapOpen: false, request: newRequest });
    await get().fetchPreview();
  },

  closeStudio: () => {
    chartPreview.cancel();
    set({ isStudioOpen: false, previewBase64: null, isLoadingPreview: false, previewError: null });
  },

  openSaveMapModal: async (overrides) => {
    get().closeStudio();
    saveMapPreview.cancel();
    const mapState = useMapStore.getState();
    const climateState = useClimateStore.getState();
    const region = mapState.selectedRegion || mapState.activeRegion;

    if (!region && !overrides?.region_name) {
      set({
        isSaveMapOpen: true,
        isStudioOpen: false,
        saveMapPreviewBase64: null,
        saveMapPreviewError: null,
        isLoadingSaveMapPreview: false,
        saveMapRequest: {
          ...get().saveMapRequest,
          region_name: '',
          variable: climateState.selectedVariable || 'temperature_2m_mean',
          ...(overrides || {}),
        },
      });
      return;
    }

    const mapRegionName = region?.short_name || region?.display_name || '';
    const locName = overrides?.region_name || mapRegionName;
    const cc = (overrides?.country_code as string) || (region ? (region.country_code_3 || region.country_code_2 || 'WLD') : 'WLD');
    const admLevel = overrides?.admin_level ?? mapState.adminLevel ?? region?.admin_level_hint ?? 1;
    const curVar = overrides?.variable || climateState.selectedVariable || 'temperature_2m_mean';

    const { gridResult } = climateState;
    const usesMapSelection = curVar === climateState.selectedVariable &&
      locName === mapRegionName && mapRegionName === gridResult.region_name &&
      (!overrides?.country_code || overrides.country_code === (region?.country_code_3 || region?.country_code_2 || 'WLD')) &&
      admLevel === mapState.adminLevel &&
      (overrides?.osm_id === undefined || overrides.osm_id === region?.osm_id) &&
      (overrides?.osm_type === undefined || overrides.osm_type === region?.osm_type) &&
      (!overrides?.start_date || overrides.start_date === climateState.startDate) &&
      (!overrides?.end_date || overrides.end_date === climateState.endDate) &&
      (!overrides?.aggregation_mode || overrides.aggregation_mode === climateState.aggregationMode);
    const rainfallBounds = curVar === 'precipitation_sum'
      ? (usesMapSelection ? climateState.appliedRainfallBounds : null) ?? computeRainfallBounds(
        climateState.rainfallScaleMode,
        overrides?.vis_min ?? climateState.rainfallCustomMin,
        overrides?.vis_max ?? climateState.rainfallCustomMax,
        overrides?.start_date || climateState.startDate,
        overrides?.end_date || climateState.endDate,
        usesMapSelection ? climateState.gridResult.points : [],
      )
      : null;
    const displayColormap = getDisplayedColormap(
      curVar, rainfallBounds, usesMapSelection ? climateState.geeTileColorStops : null,
    );

    const layer = captureSaveMapLayer(climateState, usesMapSelection);

    const newMapRequest: FigureRequest = {
      ...get().saveMapRequest,
      figure_type: 'spatial_map',
      region_name: locName,
      country_code: cc,
      admin_level: admLevel,
      osm_id: region ? (region.osm_id || null) : null,
      osm_type: region ? (region.osm_type || null) : null,
      parent_chain: region ? (region.parent_chain || []) : [],
      latitude: region ? region.lat : (overrides?.latitude ?? 0),
      longitude: region ? region.lon : (overrides?.longitude ?? 0),
      variable: curVar,
      ...layer,
      start_year: Number.parseInt(layer.start_date, 10) || 2020,
      end_year: Number.parseInt(layer.end_date, 10) || 2026,
      grid_size: layer.climate_grid ? (climateState.gridSize || 6) : 5,
      vis_min: rainfallBounds?.min,
      vis_max: rainfallBounds?.max,
      map_color_scale: getMapColorScale(displayColormap),
      rainfall_scale_mode: climateState.rainfallScaleMode,
      ...(overrides || {}),
    };

    set({ isSaveMapOpen: true, isStudioOpen: false, saveMapRequest: newMapRequest });
    await get().fetchSaveMapPreview();
  },

  closeSaveMapModal: () => {
    saveMapPreview.cancel();
    set({ isSaveMapOpen: false, saveMapPreviewBase64: null, isLoadingSaveMapPreview: false, saveMapPreviewError: null });
  },

  loadCatalog: async () => {
    try {
      const cat = await fetchFigureCatalog();
      set({ catalog: cat });
    } catch (e) {
      console.warn('[studio] Catalog load fallback:', e);
    }
  },

  fetchPreview: async () => {
    chartPreview.schedule(get().request, ({ image, loading, error }) => {
      set({ previewBase64: image, isLoadingPreview: loading, previewError: error });
    });
  },

  fetchSaveMapPreview: async () => {
    saveMapPreview.schedule(get().saveMapRequest, ({ image, loading, error }) => {
      set({ saveMapPreviewBase64: image, isLoadingSaveMapPreview: loading, saveMapPreviewError: error });
    });
  },

  setFigureType: (type) => {
    set((state) => ({ request: { ...state.request, figure_type: type } }));
    get().fetchPreview();
  },

  setVariable: (variable) => {
    set((state) => ({ request: { ...state.request, variable } }));
    get().fetchPreview();
  },

  setYearRange: (startYear, endYear) => {
    set((state) => ({
      request: { ...state.request, start_year: startYear, end_year: endYear },
    }));
    get().fetchPreview();
  },

  setBaselinePeriod: (baseline) => {
    set((state) => ({ request: { ...state.request, baseline_period: baseline } }));
    get().fetchPreview();
  },

  setPreset: (preset) => {
    set((state) => ({ request: { ...state.request, preset } }));
    get().fetchPreview();
  },

  setSaveMapPreset: (preset) => {
    set((state) => ({ saveMapRequest: { ...state.saveMapRequest, preset } }));
    get().fetchSaveMapPreview();
  },

  setTheme: (theme) => {
    set((state) => ({ request: { ...state.request, theme } }));
    get().fetchPreview();
  },

  setSaveMapTheme: (theme) => {
    set((state) => ({ saveMapRequest: { ...state.saveMapRequest, theme } }));
    get().fetchSaveMapPreview();
  },

  setSaveMapRainfallScale: (mode: RainfallScaleMode, min?: number, max?: number) => {
    const climateState = useClimateStore.getState();
    const curReq = get().saveMapRequest;
    const customMin = typeof min === 'number' ? min : climateState.rainfallCustomMin;
    const customMax = typeof max === 'number' ? max : climateState.rainfallCustomMax;
    const bounds = computeRainfallBounds(
      mode,
      customMin,
      customMax,
      curReq.start_date || climateState.startDate,
      curReq.end_date || climateState.endDate,
      curReq.climate_grid || climateState.gridResult.points
    );
    const previousStops = curReq.map_layer === 'gee_tiles' ? curReq.map_color_scale?.stops : undefined;
    const palette = previousStops?.map(({ color }, index) => ({
      color,
      value: index === previousStops.length - 1
        ? bounds.max
        : bounds.min + (bounds.max - bounds.min) * index / (previousStops.length - 1),
    }));

    set((state) => ({
      saveMapRequest: {
        ...state.saveMapRequest,
        rainfall_scale_mode: mode,
        vis_min: bounds.min,
        vis_max: bounds.max,
        map_color_scale: getMapColorScale(getDisplayedColormap('precipitation_sum', bounds, palette)),
      },
    }));
    get().fetchSaveMapPreview();
  },

  setDpi: (dpi) => set((state) => ({ request: { ...state.request, dpi } })),

  setFormat: (format) => set((state) => ({ request: { ...state.request, format } })),

  setExporting: (exporting, message = null) =>
    set({ isExporting: exporting, exportStatusMessage: message }),
}));
