// Six boxes drawn over one real input: paste works, screen readers get a single field, and the
// clipboard is never read by the app (M-13).
import { TextInput, View } from 'react-native';

import { AppText } from './AppText';

import { t } from '@/i18n';
import { cleanCode } from '@/lib/validators';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const BOXES = [0, 1, 2, 3, 4, 5];

export function OtpInput({
  value,
  onChange,
  autoFocus,
}: {
  value: string;
  onChange: (code: string) => void;
  autoFocus?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 8 }} aria-hidden>
        {BOXES.map((i) => {
          const active = i === Math.min(value.length, 5);
          return (
            <View
              key={i}
              style={{
                flex: 1,
                height: 60,
                borderRadius: radius.input,
                borderWidth: active ? 2.5 : 1.5,
                borderColor: active ? colors.primary : colors.textMuted,
                backgroundColor: colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppText variant="h1" maxFontSizeMultiplier={1.4}>
                {value.charAt(i)}
              </AppText>
            </View>
          );
        })}
      </View>
      <TextInput
        accessibilityLabel={t('otp.fieldLabel')}
        value={value}
        onChangeText={(text) => onChange(cleanCode(text))}
        keyboardType="number-pad"
        autoComplete="off"
        textContentType="none"
        autoFocus={autoFocus}
        caretHidden
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0.02 }}
      />
    </View>
  );
}
