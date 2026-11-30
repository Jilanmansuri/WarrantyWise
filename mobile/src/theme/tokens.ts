import { Platform } from 'react-native';
import { MD3DarkTheme, MD3LightTheme, configureFonts } from 'react-native-paper';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ThemePalette {
  primary: string;
  primaryDark: string;
  primaryAccent: string;
  primaryLight: string;
  primaryMuted: string;
  heroBg: string;
  heroBorder: string;
  buttonBg: string;
  buttonText: string;
  emerald: string;
  emeraldBright: string;
  emeraldBg: string;
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
  info: string;
  infoBg: string;
}

export const LightPalette: ThemePalette = {
  primary: '#0F295C',
  primaryDark: '#091B40',
  primaryAccent: '#1E40AF',
  primaryLight: '#E8EEF9',
  primaryMuted: '#3B5998',
  heroBg: '#0F295C',
  heroBorder: '#1E3A8A',
  buttonBg: '#0F295C',
  buttonText: '#FFFFFF',
  emerald: '#059669',
  emeraldBright: '#34D399',
  emeraldBg: '#ECFDF5',
  background: '#F5F7FB',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  border: '#E5ECF6',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  success: '#15803D',
  successBg: '#DCFCE7',
  warning: '#B45309',
  warningBg: '#FEF3C7',
  danger: '#B91C1C',
  dangerBg: '#FEE2E2',
  info: '#1D4ED8',
  infoBg: '#DBEAFE',
};

export const DarkPalette: ThemePalette = {
  primary: '#60A5FA',
  primaryDark: '#091122',
  primaryAccent: '#93C5FD',
  primaryLight: '#172554',
  primaryMuted: '#93C5FD',
  heroBg: '#102145',
  heroBorder: '#1E3A8A',
  buttonBg: '#2563EB',
  buttonText: '#FFFFFF',
  emerald: '#34D399',
  emeraldBright: '#34D399',
  emeraldBg: '#064E3B',
  background: '#0B1120',
  surface: '#111827',
  surfaceMuted: '#1E293B',
  border: '#273549',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  success: '#4ADE80',
  successBg: '#052E16',
  warning: '#FBBF24',
  warningBg: '#451A03',
  danger: '#F87171',
  dangerBg: '#450A0A',
  info: '#60A5FA',
  infoBg: '#172554',
};

export const Palette = LightPalette;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const Radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const CardShadow = Platform.select({
  ios: {
    shadowColor: '#0F295C',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
  },
  android: {
    elevation: 2,
  },
  default: {
    shadowColor: '#0F295C',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
  },
});

export const HeroShadow = Platform.select({
  ios: {
    shadowColor: '#0F295C',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
  },
  android: {
    elevation: 6,
  },
  default: {
    shadowColor: '#0F295C',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
  },
});

export const paperTheme = {
  ...MD3LightTheme,
  roundness: 12,
  fonts: configureFonts({ config: {} }),
  colors: {
    ...MD3LightTheme.colors,
    primary: LightPalette.primary,
    onPrimary: '#FFFFFF',
    primaryContainer: LightPalette.primaryLight,
    onPrimaryContainer: LightPalette.primary,
    secondary: LightPalette.primaryAccent,
    onSecondary: '#FFFFFF',
    background: LightPalette.background,
    surface: LightPalette.surface,
    surfaceVariant: LightPalette.surfaceMuted,
    onSurface: LightPalette.textPrimary,
    onSurfaceVariant: LightPalette.textSecondary,
    outline: LightPalette.border,
    error: LightPalette.danger,
  },
};

export const darkPaperTheme = {
  ...MD3DarkTheme,
  roundness: 12,
  fonts: configureFonts({ config: {} }),
  colors: {
    ...MD3DarkTheme.colors,
    primary: DarkPalette.buttonBg,
    onPrimary: '#FFFFFF',
    primaryContainer: DarkPalette.primaryLight,
    onPrimaryContainer: DarkPalette.textPrimary,
    secondary: DarkPalette.primaryAccent,
    onSecondary: '#FFFFFF',
    background: DarkPalette.background,
    surface: DarkPalette.surface,
    surfaceVariant: DarkPalette.surfaceMuted,
    onSurface: DarkPalette.textPrimary,
    onSurfaceVariant: DarkPalette.textSecondary,
    outline: DarkPalette.border,
    error: DarkPalette.danger,
  },
};
