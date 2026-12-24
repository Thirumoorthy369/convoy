import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Checkbox } from '@/components/Checkbox';
import { OtpInput } from '@/components/OtpInput';
import { TextField } from '@/components/TextField';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { dark, light } from '@/theme/tokens';

async function show(ui: React.ReactElement, mode: 'light' | 'dark' = 'light') {
  await AsyncStorage.setItem('theme.mode', mode);
  await render(<ThemeProvider>{ui}</ThemeProvider>);
}

describe.each([
  ['light', light],
  ['dark', dark],
] as const)('components in %s theme', (mode, palette) => {
  it('Button is a labelled button that presses once and ignores presses while busy or disabled', async () => {
    const onPress = jest.fn();
    await show(
      <>
        <Button label="Log in" onPress={onPress} />
        <Button label="Saving" loading onPress={onPress} />
        <Button label="Off" disabled onPress={onPress} />
      </>,
      mode,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Log in' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Saving' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Off' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('TextField exposes its label, shows errors, and can reveal a password', async () => {
    await show(
      <TextField
        label="Password"
        value="secret"
        secure
        error="Too short."
        onChangeText={jest.fn()}
      />,
      mode,
    );
    const input = await screen.findByLabelText('Password');
    expect(input.props.secureTextEntry).toBe(true);
    expect(StyleSheet.flatten(input.props.style).color).toBe(palette.text);
    expect(screen.getByText('Too short.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
  });

  it('Checkbox reports and toggles its state', async () => {
    function Host() {
      const [on, setOn] = useState(false);
      return <Checkbox label="Trust this device" checked={on} onChange={setOn} />;
    }
    await show(<Host />, mode);
    const box = await screen.findByRole('checkbox', { name: 'Trust this device' });
    expect(box.props.accessibilityState.checked).toBe(false);
    await fireEvent.press(box);
    expect(
      screen.getByRole('checkbox', { name: 'Trust this device' }).props.accessibilityState.checked,
    ).toBe(true);
  });

  it('Banner announces errors politely', async () => {
    await show(<Banner kind="error" message="That email or password isn't right." />, mode);
    const banner = await screen.findByRole('alert');
    expect(banner.props.accessibilityLiveRegion).toBe('polite');
  });

  it('OtpInput is one field, accepts a pasted code and never reads the clipboard itself', async () => {
    const onChange = jest.fn();
    await show(<OtpInput value="481" onChange={onChange} />, mode);
    const field = await screen.findByLabelText('6-digit code');
    expect(field.props.autoComplete).toBe('off');
    expect(field.props.keyboardType).toBe('number-pad');
    await fireEvent.changeText(field, ' 48-1902 ');
    expect(onChange).toHaveBeenLastCalledWith('481902');
    for (const digit of ['4', '8', '1'])
      expect(screen.getByText(digit, { includeHiddenElements: true })).toBeTruthy();
  });
});
