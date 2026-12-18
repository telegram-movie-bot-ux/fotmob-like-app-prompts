import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { darkColors, lightColors, type ThemeColors } from '@pitchside/core';

export type ThemePref = 'system' | 'light' | 'dark';
interface ThemeCtx { colors: ThemeColors; dark: boolean; pref: ThemePref; setPref: (p: ThemePref) => void }

const Ctx = createContext<ThemeCtx>({ colors: darkColors, dark: true, pref: 'system', setPref: () => {} });
const KEY = 'pitchside.theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('system');
  useEffect(() => { AsyncStorage.getItem(KEY).then((v) => v && setPrefState(v as ThemePref)); }, []);
  const dark = pref === 'system' ? system !== 'light' : pref === 'dark';
  const value = useMemo<ThemeCtx>(() => ({
    colors: dark ? darkColors : lightColors, dark, pref,
    setPref: (p) => { setPrefState(p); void AsyncStorage.setItem(KEY, p); },
  }), [dark, pref]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
