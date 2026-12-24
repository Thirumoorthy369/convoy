import { useRouter } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from './Icon';

import { t } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';

/** Page frame: safe areas, keyboard handling, scrolling, and a centered column on wide screens. */
export function Screen({ children, back }: { children: React.ReactNode; back?: boolean }) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}
        >
          <View style={{ width: '100%', maxWidth: 480, flexGrow: 1, padding: 22, gap: 18 }}>
            {back ? <BackButton /> : null}
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function BackButton() {
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('nav.back')}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      style={{
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: colors.surfaceAlt,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name="back" color={colors.text} />
    </Pressable>
  );
}
