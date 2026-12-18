import AsyncStorage from '@react-native-async-storage/async-storage';
import { ExtensionStorage } from '@bacons/apple-targets';
import { sendToWatch } from '../liveActivity';
import { SNAPSHOT_KEY, type WidgetSnapshot } from './snapshot';

/** Shared with the widget extension and the watch app through the app group. */
export const APP_GROUP = 'group.app.pitchside.mobile';
const storage = new ExtensionStorage(APP_GROUP);

export async function publishWidgets(s: WidgetSnapshot) {
  await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(s));
  storage.set('snapshot', JSON.stringify(s));
  ExtensionStorage.reloadWidget();
  sendToWatch(JSON.stringify(s));
}
