import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, screen } from '@testing-library/react-native';
import { Text, useColorScheme } from 'react-native';

import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { dark, light } from '@/theme/tokens';

function Probe() {
  const { colors, mode, scheme, setMode } = useTheme();
  return (
    <>
      <Text testID="mode">{mode}</Text>
      <Text testID="scheme">{scheme}</Text>
      <Text testID="bg">{colors.bg}</Text>
      <Text testID="set-dark" onPress={() => setMode('dark')}>
        dark
      </Text>
      <Text testID="set-light" onPress={() => setMode('light')}>
        light
      </Text>
      <Text testID="set-system" onPress={() => setMode('system')}>
        system
      </Text>
    </>
  );
}

async function renderProbe() {
  await render(
    <ThemeProvider>
      <Probe />
    </ThemeProvider>,
  );
  return screen.findByTestId('mode');
}

const text = (id: string) => screen.getByTestId(id).props.children as string;

describe('ThemeProvider', () => {
  let systemScheme: 'light' | 'dark' | null;

  beforeEach(async () => {
    await AsyncStorage.clear();
    systemScheme = 'light';
    // The RN jest preset replaces useColorScheme with a jest.fn (default 'light').
    (useColorScheme as jest.Mock).mockImplementation(() => systemScheme);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('defaults to "system" and follows a dark OS scheme', async () => {
    systemScheme = 'dark';
    await renderProbe();
    expect(text('mode')).toBe('system');
    expect(text('scheme')).toBe('dark');
    expect(text('bg')).toBe(dark.bg);
  });

  it('follows a light OS scheme, and falls back to light when the OS reports none', async () => {
    await renderProbe();
    expect(text('bg')).toBe(light.bg);
    systemScheme = null;
    await screen.unmount();
    await renderProbe();
    expect(text('scheme')).toBe('light');
  });

  it('restores a persisted explicit mode that overrides the OS scheme', async () => {
    systemScheme = 'dark';
    await AsyncStorage.setItem('theme.mode', 'light');
    await renderProbe();
    expect(text('mode')).toBe('light');
    expect(text('bg')).toBe(light.bg);
  });

  it('setMode switches theme immediately and persists the choice', async () => {
    await renderProbe();
    await act(async () => {
      screen.getByTestId('set-dark').props.onPress();
    });
    expect(text('bg')).toBe(dark.bg);
    expect(await AsyncStorage.getItem('theme.mode')).toBe('dark');

    await act(async () => {
      screen.getByTestId('set-system').props.onPress();
    });
    expect(text('mode')).toBe('system');
    expect(await AsyncStorage.getItem('theme.mode')).toBe('system');
  });

  it('ignores an invalid persisted value and uses "system"', async () => {
    await AsyncStorage.setItem('theme.mode', 'purple');
    await renderProbe();
    expect(text('mode')).toBe('system');
  });

  it('still renders (mode "system") when storage read fails', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    await renderProbe();
    expect(text('mode')).toBe('system');
  });

  it('keeps the chosen mode in memory when storage write fails', async () => {
    await renderProbe();
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk'));
    await act(async () => {
      screen.getByTestId('set-dark').props.onPress();
    });
    expect(text('bg')).toBe(dark.bg);
  });

  it('useTheme throws a clear error outside the provider', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(render(<Probe />)).rejects.toThrow(/ThemeProvider/);
  });
});
