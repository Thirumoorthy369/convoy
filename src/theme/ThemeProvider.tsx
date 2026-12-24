import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { z } from 'zod';

import { dark, light, type Colors } from './tokens';

export const THEME_MODE_KEY = 'theme.mode';

const ModeSchema = z.enum(['light', 'dark', 'system']);
export type ThemeMode = z.infer<typeof ModeSchema>;
export type ThemeScheme = 'light' | 'dark';

type ThemeContextValue = {
  colors: Colors;
  mode: ThemeMode;
  /** The scheme actually applied (mode resolved against the OS setting). */
  scheme: ThemeScheme;
  setMode: (mode: ThemeMode) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

async function readStoredMode(): Promise<ThemeMode> {
  try {
    const parsed = ModeSchema.safeParse(await AsyncStorage.getItem(THEME_MODE_KEY));
    return parsed.success ? parsed.data : 'system';
  } catch {
    return 'system';
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme() ?? 'light';
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void readStoredMode().then((stored) => {
      if (!active) return;
      setModeState(stored);
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    // Persistence is best effort: the in-memory choice still applies if storage fails.
    void AsyncStorage.setItem(THEME_MODE_KEY, next).catch(() => undefined);
  }, []);

  const scheme: ThemeScheme = mode === 'system' ? systemScheme : mode;
  const value = useMemo<ThemeContextValue>(
    () => ({ colors: scheme === 'dark' ? dark : light, mode, scheme, setMode }),
    [scheme, mode, setMode],
  );

  // Hold rendering until the stored mode is known so the app never flashes the wrong theme.
  if (!ready) return null;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
