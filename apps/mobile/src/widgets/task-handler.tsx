import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { api } from '../api';
import { loadToken } from '../token';
import { NextMatchWidget } from './NextMatchWidget';
import { buildSnapshot, SNAPSHOT_KEY, type WidgetSnapshot } from './snapshot';

/** Runs headless when Android adds, resizes or refreshes the widget (every 30 min by default). */
export async function widgetTaskHandler({ widgetAction, renderWidget }: WidgetTaskHandlerProps) {
  if (widgetAction === 'WIDGET_DELETED' || widgetAction === 'WIDGET_CLICK') return;
  let snap: WidgetSnapshot | null = await AsyncStorage.getItem(SNAPSHOT_KEY).then((v) => (v ? JSON.parse(v) : null)).catch(() => null);
  renderWidget(NextMatchWidget({ snapshot: snap }));
  try {
    if (!(await loadToken())) return;
    snap = buildSnapshot(await api.feed(), snap?.hideScores ?? false);
    await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snap));
    renderWidget(NextMatchWidget({ snapshot: snap }));
  } catch { /* offline: keep the cached snapshot */ }
}
