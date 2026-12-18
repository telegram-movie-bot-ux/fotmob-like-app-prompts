/** Personal season numbers and the shareable recap card (SVG, rendered on the server and in the apps). */
export interface PersonalStats {
  season: string;
  displayName: string;
  matchesWatched: number;
  goalsWatched: number;
  favouriteTeam: string | null;
  predictions: { made: number; points: number; exact: number; outcomes: number; accuracy: number };
  fantasy: { weeks: number; points: number; best: number | null };
  fanRatings: number;
  chatMessages: number;
  bestPrediction: string | null;
}

/** Share of settled predictions with the right result (0-1). */
export const predictionAccuracy = (made: number, outcomes: number) => (made > 0 ? outcomes / made : 0);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** 1080x1350 portrait card in Pitchside colours. Self-contained: no fonts or images to fetch. */
export function recapSvg(s: PersonalStats): string {
  const tiles: [string, string][] = [
    [String(s.matchesWatched), 'matches watched'],
    [String(s.goalsWatched), 'goals seen live'],
    [`${Math.round(s.predictions.accuracy * 100)}%`, 'predictions right'],
    [String(s.predictions.exact), 'exact scores'],
    [String(s.fantasy.points), 'fantasy points'],
    [String(s.fanRatings), 'players rated'],
  ];
  const tile = ([value, label]: [string, string], i: number) => {
    const x = 80 + (i % 2) * 480, y = 470 + Math.floor(i / 2) * 230;
    return `<g><rect x="${x}" y="${y}" width="440" height="200" rx="28" fill="#0E2A1F" stroke="#1F4A37"/>` +
      `<text x="${x + 36}" y="${y + 112}" font-size="88" font-weight="800" fill="#C6FF3D">${esc(value)}</text>` +
      `<text x="${x + 36}" y="${y + 162}" font-size="34" fill="#A9C4B5">${esc(label)}</text></g>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" font-family="Inter, Helvetica, Arial, sans-serif">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B3D2A"/><stop offset="1" stop-color="#04140D"/></linearGradient></defs>
<rect width="1080" height="1350" fill="url(#g)"/>
<circle cx="980" cy="120" r="260" fill="#C6FF3D" opacity="0.07"/>
<text x="80" y="150" font-size="56" font-weight="900" fill="#FFFFFF">Pitch<tspan fill="#C6FF3D">side</tspan></text>
<text x="80" y="250" font-size="44" fill="#A9C4B5">${esc(s.season)} season recap</text>
<text x="80" y="340" font-size="76" font-weight="800" fill="#FFFFFF">${esc(clip(s.displayName, 22))}</text>
${s.favouriteTeam ? `<text x="80" y="410" font-size="38" fill="#A9C4B5">Most followed: <tspan fill="#FFFFFF" font-weight="700">${esc(clip(s.favouriteTeam, 28))}</tspan></text>` : ''}
${tiles.map(tile).join('\n')}
${s.bestPrediction ? `<text x="80" y="1250" font-size="34" fill="#A9C4B5">Best call: <tspan fill="#FFFFFF" font-weight="700">${esc(clip(s.bestPrediction, 40))}</tspan></text>` : ''}
<text x="1000" y="1300" text-anchor="end" font-size="28" fill="#5E8070">pitchside.app</text>
</svg>`;
}
