// An opened invite link or scanned QR code. It only offers to join: nothing happens without a press.
import { useLocalSearchParams, useRouter } from 'expo-router';

import { joinTrip } from './api';
import { parseCode, spacedCode } from './inviteCode';
import { useTripAction } from './queries';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { t } from '@/i18n';

export function JoinLinkScreen() {
  const router = useRouter();
  const code = parseCode(useLocalSearchParams().code);
  const { run, busy, error } = useTripAction();

  const join = () =>
    void run(
      () => joinTrip(code!),
      (joined) => router.replace(`/trip/${joined.trip_id}`),
    );

  return (
    <Screen>
      <AppText variant="h1" weight="extrabold" accessibilityRole="header">
        {t('join.confirmTitle')}
      </AppText>
      {code ? (
        <>
          <AppText variant="h2" weight="bold" center selectable>
            {spacedCode(code)}
          </AppText>
          <AppText muted>{t('join.confirmText')}</AppText>
        </>
      ) : (
        <Banner kind="error" message={t('trip.error.invite')} />
      )}
      {error ? <Banner kind="error" message={error} /> : null}
      {code ? <Button label={t('join.submit')} loading={busy} onPress={join} /> : null}
      <Button
        label={t('join.notNow')}
        variant="secondary"
        onPress={() => router.replace('/home')}
      />
    </Screen>
  );
}
