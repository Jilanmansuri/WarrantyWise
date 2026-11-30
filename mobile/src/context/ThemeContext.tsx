import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { authApi } from '../services/api';
import { getStoredThemePreference, saveStoredThemePreference } from '../services/storage';
import { DarkPalette, LightPalette, ThemeMode, ThemePalette } from '../theme/tokens';
import { useAuth } from './AuthContext';

interface ThemeContextValue {
  themePreference: ThemeMode;
  isDark: boolean;
  colors: ThemePalette;
  setThemePreference: (mode: ThemeMode) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, updateUserLocal } = useAuth();
  const systemScheme = useColorScheme();
  const [localOverride, setLocalOverride] = useState<ThemeMode | null>(null);

  useEffect(() => {
    let active = true;
    void getStoredThemePreference().then((stored) => {
      if (active && stored) {
        setLocalOverride(stored);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const themePreference: ThemeMode = localOverride ?? user?.themePreference ?? 'light';
  const isDark =
    themePreference === 'dark' || (themePreference === 'system' && systemScheme === 'dark');
  const colors = isDark ? DarkPalette : LightPalette;

  const setThemePreference = useCallback(
    async (mode: ThemeMode) => {
      setLocalOverride(mode);
      await saveStoredThemePreference(mode);
      if (user) {
        updateUserLocal({ ...user, themePreference: mode });
        try {
          const updated = await authApi.updateProfile({ themePreference: mode });
          updateUserLocal(updated);
        } catch {
          // Local override remains active if offline or waiting for backend redeploy
        }
      }
    },
    [updateUserLocal, user]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ themePreference, isDark, colors, setThemePreference }),
    [themePreference, isDark, colors, setThemePreference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useAppTheme must be used inside ThemeProvider');
  }
  return ctx;
}

export function useThemedStyles<T>(factory: (colors: ThemePalette, isDark: boolean) => T): T {
  const { colors, isDark } = useAppTheme();
  return useMemo(() => factory(colors, isDark), [factory, colors, isDark]);
}
