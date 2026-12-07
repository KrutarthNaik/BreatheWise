import { OfficialStationStatus } from '../types/airQuality';

export interface OfficialAQProvider {
  id: string;
  name: string;
  isConfigured: () => boolean;
  fetchStationStatus: (lat: number, lon: number, cityName: string) => Promise<OfficialStationStatus>;
}

/**
 * Placeholder provider for official CPCB CAAQMS ground stations.
 * BreatheWise never scrapes restricted endpoints or embeds paid/private API credentials;
 * when no authorized public endpoint is configured, it returns an explicit unavailable status.
 */
export const cpcbOfficialStationProvider: OfficialAQProvider = {
  id: 'cpcb_caaqms',
  name: 'CPCB CAAQMS Official Ground Network',
  isConfigured: () => false,
  async fetchStationStatus(): Promise<OfficialStationStatus> {
    return {
      available: false,
      providerId: 'cpcb_caaqms',
      providerName: 'CPCB CAAQMS Official Ground Network',
      unavailableReason:
        'No authorized public CPCB station API feed is configured (restricted scraping and paid keys are disabled).',
    };
  },
};

export async function getOfficialStationStatus(
  lat: number,
  lon: number,
  cityName: string,
  provider: OfficialAQProvider = cpcbOfficialStationProvider
): Promise<OfficialStationStatus> {
  if (!provider.isConfigured()) {
    return provider.fetchStationStatus(lat, lon, cityName);
  }
  try {
    return await provider.fetchStationStatus(lat, lon, cityName);
  } catch (err: any) {
    return {
      available: false,
      providerId: provider.id,
      providerName: provider.name,
      unavailableReason: err?.message || 'Official ground-station provider is currently unreachable.',
    };
  }
}
