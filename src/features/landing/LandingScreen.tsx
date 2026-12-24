// S02: public landing page (F-01, US-08). Needs no permissions and makes no server calls.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { BrandMark, Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { DemoMap } from '@/features/demo/DemoMap';
import { t, type StringKey } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const STEPS = [
  ['landing.step1', 'landing.step1Text'],
  ['landing.step2', 'landing.step2Text'],
  ['landing.step3', 'landing.step3Text'],
] as const;

const FEATURES: [StringKey, StringKey][] = [
  ['landing.map', 'landing.mapText'],
  ['landing.rally', 'landing.rallyText'],
  ['landing.sos', 'landing.sosText'],
  ['landing.offline', 'landing.offlineText'],
  ['landing.ghost', 'landing.ghostText'],
  ['landing.replay', 'landing.replayText'],
];

const FAQ: [StringKey, StringKey][] = [
  ['landing.q1', 'landing.a1'],
  ['landing.q2', 'landing.a2'],
  ['landing.q3', 'landing.a3'],
];

function Header() {
  const { colors, scheme, setMode } = useTheme();
  const router = useRouter();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <BrandMark background={colors.primary} foreground={colors.onPrimary} />
      <AppText variant="h2" weight="extrabold" style={{ flex: 1 }}>
        {t('app.name')}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('nav.switchTheme')}
        onPress={() => setMode(scheme === 'dark' ? 'light' : 'dark')}
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          backgroundColor: colors.surfaceAlt,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={scheme === 'dark' ? 'sun' : 'moon'} color={colors.text} />
      </Pressable>
      <Button label={t('landing.login')} variant="ghost" onPress={() => router.push('/login')} />
    </View>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={question}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        <AppText variant="small" style={{ flex: 1 }}>
          {question}
        </AppText>
        <AppText variant="h2" muted>
          {open ? '−' : '+'}
        </AppText>
      </Pressable>
      {open ? (
        <AppText variant="small" muted style={{ paddingBottom: 12 }}>
          {answer}
        </AppText>
      ) : null}
    </View>
  );
}

export function LandingScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const card = {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.card,
  };

  return (
    <Screen>
      <Header />
      <View style={{ gap: 12 }}>
        <AppText
          variant="display"
          weight="extrabold"
          accessibilityRole="header"
          style={{ fontSize: 36, lineHeight: 42 }}
        >
          {t('landing.title')}
        </AppText>
        <AppText muted>{t('landing.subtitle')}</AppText>
      </View>
      <View style={{ gap: 12 }}>
        <Button label={t('landing.create')} onPress={() => router.push('/signup')} />
        <Button
          label={t('landing.haveAccount')}
          variant="secondary"
          onPress={() => router.push('/login')}
        />
      </View>

      <View style={[card, { overflow: 'hidden', borderRadius: 20 }]}>
        <DemoMap />
        <View style={{ padding: 14, gap: 4 }}>
          <AppText variant="small" weight="bold">
            {t('landing.demoBadge')}
          </AppText>
          <AppText variant="caption" muted>
            {t('landing.demoNote')}
          </AppText>
        </View>
      </View>

      <AppText variant="h2" accessibilityRole="header">
        {t('landing.how')}
      </AppText>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {STEPS.map(([title, text], i) => (
          <View key={title} style={{ flex: 1, gap: 6 }}>
            <AppText variant="h1" weight="extrabold" color={colors.primary}>
              {i + 1}
            </AppText>
            <AppText variant="small" weight="bold">
              {t(title)}
            </AppText>
            <AppText variant="caption" muted>
              {t(text)}
            </AppText>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {FEATURES.map(([title, text]) => (
          <View key={title} style={[card, { flexBasis: '47%', flexGrow: 1, padding: 14, gap: 4 }]}>
            <AppText variant="small" weight="bold">
              {t(title)}
            </AppText>
            <AppText variant="caption" muted>
              {t(text)}
            </AppText>
          </View>
        ))}
      </View>

      <View
        style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.button, padding: 14 }}
      >
        <AppText variant="small" weight="semibold" center>
          {t('landing.trust')}
        </AppText>
      </View>

      <View>
        <AppText variant="h2" accessibilityRole="header">
          {t('landing.faq')}
        </AppText>
        {FAQ.map(([q, a]) => (
          <FaqItem key={q} question={t(q)} answer={t(a)} />
        ))}
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
        <Button
          label={t('legal.privacy')}
          variant="ghost"
          onPress={() => router.push('/legal/privacy')}
        />
        <Button
          label={t('legal.terms')}
          variant="ghost"
          onPress={() => router.push('/legal/terms')}
        />
      </View>
    </Screen>
  );
}
