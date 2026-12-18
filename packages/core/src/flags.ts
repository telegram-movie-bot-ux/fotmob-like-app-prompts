/**
 * Feature flags. xG-based features need a provider that supplies xG
 * (planned: Sportmonks xG add-on). API-Football alone does not, so they're off.
 */
export interface FeatureFlags {
  xg: boolean;          // xG stat rows, xG tables, deserved result
  shotMap: boolean;
  momentum: boolean;
  aiInsights: boolean;
  socialChat: boolean;
  fantasy: boolean;
}

export const defaultFlags: FeatureFlags = {
  xg: false,
  shotMap: false,
  momentum: false,
  aiInsights: false,
  socialChat: false,
  fantasy: false,
};
