/** Pitchside brand tokens: deep green + electric lime. Shared by mobile and web. */
export const palette = {
  green950: '#04140D',
  green900: '#072A1B',
  green800: '#0B3D27',
  green700: '#0F5134',
  green600: '#146B45',
  lime400: '#C6FF3D',
  lime500: '#B0F01F',
  lime600: '#8FCC00',
  white: '#FFFFFF',
  gray50: '#F5F7F6',
  gray100: '#E8ECEA',
  gray200: '#D3D9D6',
  gray400: '#8A9690',
  gray500: '#6B7771',
  gray700: '#3A4440',
  gray800: '#222A26',
  gray900: '#141A17',
  red500: '#FF4D4F',
  yellow400: '#FFD43B',
  blue400: '#4DABF7',
} as const;

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  /** Text/icon on top of `primary`. */
  onPrimary: string;
  accent: string;
  onAccent: string;
  live: string;
  danger: string;
  yellowCard: string;
  redCard: string;
  skeleton: string;
  tabBar: string;
}

export const lightColors: ThemeColors = {
  background: palette.gray50,
  surface: palette.white,
  surfaceAlt: palette.gray100,
  border: palette.gray200,
  text: palette.gray900,
  textMuted: palette.gray500,
  primary: palette.green700,
  onPrimary: palette.white,
  accent: palette.lime400,
  onAccent: palette.green950,
  live: palette.green600,
  danger: palette.red500,
  yellowCard: palette.yellow400,
  redCard: palette.red500,
  skeleton: palette.gray100,
  tabBar: palette.white,
};

export const darkColors: ThemeColors = {
  background: palette.green950,
  surface: '#0A1F15',
  surfaceAlt: palette.green900,
  border: '#16352A',
  text: '#EEF5F1',
  textMuted: palette.gray400,
  primary: palette.lime400,
  onPrimary: palette.green950,
  accent: palette.lime400,
  onAccent: palette.green950,
  live: palette.lime400,
  danger: palette.red500,
  yellowCard: palette.yellow400,
  redCard: palette.red500,
  skeleton: palette.green900,
  tabBar: '#061910',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 6, md: 10, lg: 16, pill: 999 } as const;
export const font = { xs: 11, sm: 13, md: 15, lg: 17, xl: 22, xxl: 28 } as const;
