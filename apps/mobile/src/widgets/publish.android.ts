import AsyncStorage from '@react-native-async-storage/async-storage';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { SNAPSHOT_KEY, type WidgetSnapshot } from './snapshot';
import { NextMatchWidget } from './NextMatchWidget';

export async function publishWidgets(s: WidgetSnapshot) {
  await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(s));
  await requestWidgetUpdate({ widgetName: 'NextMatch', renderWidget: () => NextMatchWidget({ snapshot: s }) });
}
