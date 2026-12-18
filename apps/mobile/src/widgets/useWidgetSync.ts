import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { api, qk } from '../api';
import { useSession } from '../session';
import { publishWidgets } from './publish';
import { buildSnapshot } from './snapshot';

/** While the app is open, keeps the widgets (and the watch, through the app group) on the latest match. */
export function useWidgetSync() {
  const { ready, user, prefs } = useSession();
  const feed = useQuery({ queryKey: [...qk.feed, 'widget'], queryFn: api.feed, enabled: ready && !!user && Platform.OS !== 'web', refetchInterval: 60_000 });
  useEffect(() => {
    if (feed.data) void publishWidgets(buildSnapshot(feed.data, !!prefs.hideScores, user?.timeZone)).catch(() => {});
  }, [feed.data, prefs.hideScores, user?.timeZone]);
}
