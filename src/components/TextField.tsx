import { useState } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { AppText } from './AppText';
import { Icon } from './Icon';

import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, typography } from '@/theme/tokens';

type Props = Omit<TextInputProps, 'secureTextEntry' | 'style'> & {
  label: string;
  error?: string | null;
  hint?: string;
  secure?: boolean;
};

export function TextField({ label, error, hint, secure, ...input }: Props) {
  const { colors } = useTheme();
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ gap: 6 }}>
      <AppText variant="small" weight="semibold" aria-hidden>
        {label}
      </AppText>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 52,
          borderWidth: 1.5,
          // docs: input outlines use textMuted (D-015)
          borderColor: error ? colors.danger : colors.textMuted,
          borderRadius: radius.input,
          backgroundColor: colors.surface,
        }}
      >
        <TextInput
          {...input}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          secureTextEntry={secure ? hidden : false}
          placeholderTextColor={colors.textMuted}
          style={{
            flex: 1,
            paddingHorizontal: 14,
            paddingVertical: 12,
            fontFamily: typography.body.fontFamily,
            fontSize: typography.body.fontSize,
            color: colors.text,
          }}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(hidden ? 'field.showPassword' : 'field.hidePassword')}
            onPress={() => setHidden((h) => !h)}
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name={hidden ? 'eye' : 'eyeOff'} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="small" color={colors.danger} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" muted>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}
