import { useAgentStore } from '../stores/useAgentStore';
import { useMapStore } from '../stores/useMapStore';
import { useClimateStore } from '../stores/useClimateStore';
import { useViewStore } from '../stores/useViewStore';
import { MapActionPayload, RegionCandidate } from '../types';

export function openAgentMap(mapAct: MapActionPayload) {
  const cc3 = (mapAct.country_code_3 || mapAct.country_code || '').trim() || 'WLD';
  const cc2 = (mapAct.country_code_2 || (cc3.length === 2 ? cc3 : cc3 !== 'WLD' ? cc3.slice(0, 2) : '')).trim();
  const candidate: RegionCandidate = {
    display_name: mapAct.display_name || mapAct.region_name,
    short_name: mapAct.region_name,
    lat: mapAct.lat ?? 30.0,
    lon: mapAct.lon ?? 70.0,
    osm_type: mapAct.osm_type ? String(mapAct.osm_type) : '',
    osm_id: mapAct.osm_id ? String(mapAct.osm_id) : '',
    type: 'administrative',
    category: 'boundary',
    country: cc3 !== 'WLD' ? cc3 : (mapAct.country || ''),
    country_code_2: cc2,
    country_code_3: cc3,
    admin_level_hint: (mapAct.admin_level as any) ?? 1,
    importance: 1,
    parent_chain: Array.isArray(mapAct.parent_chain) ? mapAct.parent_chain : [],
    bbox: mapAct.bbox,
  };

  const mapStore = useMapStore.getState();
  mapStore.selectRegion(candidate);
  if (mapAct.admin_level !== undefined) {
    mapStore.setAdminLevel(mapAct.admin_level as any);
  }
  if (mapAct.bbox) {
    useMapStore.setState({ targetFitBbox: mapAct.bbox });
  }
  mapStore.fetchBoundaryAndApply();

  const climateStore = useClimateStore.getState();
  climateStore.setSelectedVariable(mapAct.variable);
  climateStore.setAggregationMode(mapAct.aggregation_mode);
  climateStore.setDateRange(mapAct.start_date, mapAct.end_date);
  if (mapAct.rainfall_scale_mode) {
    climateStore.setRainfallScaleMode(mapAct.rainfall_scale_mode);
  }
  if (mapAct.rainfall_custom_min !== undefined && mapAct.rainfall_custom_max !== undefined) {
    climateStore.setRainfallCustomRange(mapAct.rainfall_custom_min, mapAct.rainfall_custom_max);
  }
  climateStore.executeSampling(candidate);

  // Collapse sidebar and close agent popover to shift focus to the interactive map
  useViewStore.getState().setSidebarCollapsed(true);
  useAgentStore.getState().closePopover();
}
