import { Pressable, View } from 'react-native';

import { AppText } from './AppText';

import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

type Option<T> = { value: T; label: string };

/** One of a few fixed values. The selected one is marked by border and weight, not colour alone. */
export function Choices<T extends number | string>({
  options,
  value,
  onChange,
}: {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={{
              minHeight: 48,
              paddingHorizontal: 16,
              justifyContent: 'center',
              borderRadius: radius.pill,
              borderWidth: selected ? 2.5 : 1,
              borderColor: selected ? colors.primary : colors.textMuted,
              backgroundColor: colors.surface,
            }}
          >
            <AppText
              variant="small"
              weight={selected ? 'bold' : 'medium'}
              maxFontSizeMultiplier={1.4}
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
