import { Platform } from 'react-native';
import { MD3DarkTheme, MD3LightTheme, configureFonts } from 'react-native-paper';

export const Palette = {
  primary: '#0F295C', // Deep authoritative navy blue
  primaryDark: '#091B40',
  primaryAccent: '#1E40AF',
  primaryLight: '#E8EEF9',
  primaryMuted: '#3B5998',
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
} as const;

export const DarkPalette = {
  primary: '#60A5FA',
  primaryAccent: '#3B82F6',
  primaryLight: '#1E293B',
  primaryMuted: '#93C5FD',
  background: '#0B1120',
  surface: '#111827',
  surfaceMuted: '#1F2937',
  border: '#334155',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
} as const;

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
    primary: Palette.primary,
    onPrimary: '#FFFFFF',
    primaryContainer: Palette.primaryLight,
    onPrimaryContainer: Palette.primary,
    secondary: Palette.primaryAccent,
    onSecondary: '#FFFFFF',
    background: Palette.background,
    surface: Palette.surface,
    surfaceVariant: Palette.surfaceMuted,
    onSurface: Palette.textPrimary,
    onSurfaceVariant: Palette.textSecondary,
    outline: Palette.border,
    error: Palette.danger,
  },
};

export const darkPaperTheme = {
  ...MD3DarkTheme,
  roundness: 12,
  fonts: configureFonts({ config: {} }),
  colors: {
    ...MD3DarkTheme.colors,
    primary: DarkPalette.primary,
    onPrimary: '#0B1120',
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
    error: '#F87171',
  },
};
