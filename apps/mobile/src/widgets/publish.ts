import AsyncStorage from '@react-native-async-storage/async-storage';
import { SNAPSHOT_KEY, type WidgetSnapshot } from './snapshot';

/** Web: nothing to update. iOS and Android have their own publish.*.ts. */
export async function publishWidgets(s: WidgetSnapshot) { await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(s)); }
