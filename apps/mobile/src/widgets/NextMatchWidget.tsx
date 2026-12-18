'use no memo';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { WidgetSnapshot } from './snapshot';

const GREEN = '#072A1B', LIME = '#C6FF3D', TEXT = '#EEF5F1', MUTED = '#8A9690';

/** Android home-screen widget: your live or next match. Tapping it opens the match. */
export function NextMatchWidget({ snapshot }: { snapshot: WidgetSnapshot | null }) {
  const m = snapshot?.match;
  const score = m && m.homeScore != null && !snapshot?.hideScores ? `${m.homeScore} - ${m.awayScore}` : m?.live ? '• - •' : null;
  return (
    <FlexWidget
      clickAction="OPEN_URI" clickActionData={{ uri: m ? `pitchside://match/${m.id}` : 'pitchside://' }}
      style={{ height: 'match_parent', width: 'match_parent', backgroundColor: GREEN, borderRadius: 20, padding: 14, flexDirection: 'column', justifyContent: 'space-between' }}>
      <TextWidget text={m ? m.competition : 'Pitchside'} style={{ fontSize: 12, color: MUTED }} maxLines={1} />
      {m ? (
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: 'match_parent' }}>
          <TextWidget text={m.homeCode} style={{ fontSize: 20, color: TEXT, fontWeight: '700' }} />
          <TextWidget text={score ?? new Date(m.kickoff).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} style={{ fontSize: 24, color: m.live ? LIME : TEXT, fontWeight: '800' }} />
          <TextWidget text={m.awayCode} style={{ fontSize: 20, color: TEXT, fontWeight: '700' }} />
        </FlexWidget>
      ) : <TextWidget text="Follow a team to see its next match here." style={{ fontSize: 14, color: TEXT }} maxLines={2} />}
      <TextWidget text={m ? (m.live ? `LIVE ${m.clock}` : m.homeScore != null ? m.clock : new Date(m.kickoff).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })) : ''} style={{ fontSize: 12, color: m?.live ? LIME : MUTED }} />
    </FlexWidget>
  );
}
