import { Image, View } from 'react-native';

import { AppText } from './AppText';

import { useTheme } from '@/theme/ThemeProvider';

type Props = { name: string; url?: string; size?: number; label: string };

/** The rider's picture, or their initial. The initial is decoration: the name is shown beside it. */
export function Avatar({ name, url, size = 40, label }: Props) {
  const { colors } = useTheme();
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (url) return <Image source={{ uri: url }} accessibilityLabel={label} style={round} />;
  return (
    <View
      aria-hidden
      style={[
        round,
        { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt },
      ]}
    >
      <AppText weight="bold" maxFontSizeMultiplier={1}>
        {[...name.trim()][0]?.toUpperCase() ?? ''}
      </AppText>
    </View>
  );
}
