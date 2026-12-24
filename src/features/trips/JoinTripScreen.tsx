// S12: join with a code. The server decides; the app only checks the length.
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { joinTrip } from './api';
import { useTripAction } from './queries';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { t } from '@/i18n';

export function JoinTripScreen() {
  const router = useRouter();
  const { run, busy, error } = useTripAction();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  async function submit() {
    const complete = code.replace(/[\s-]/g, '').length === 8;
    setCodeError(complete ? null : t('join.codeRule'));
    if (!complete) return;
    await run(
      () => joinTrip(code),
      (joined) => router.replace(`/trip/${joined.trip_id}`),
    );
  }

  return (
    <Screen back>
      <AppText variant="h1" weight="extrabold" accessibilityRole="header">
        {t('join.title')}
      </AppText>
      <AppText muted>{t('join.text')}</AppText>
      <TextField
        label={t('join.code')}
        value={code}
        onChangeText={setCode}
        error={codeError}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={11}
        onSubmitEditing={submit}
      />
      {error ? <Banner kind="error" message={error} /> : null}
      <Button label={t('join.submit')} loading={busy} onPress={submit} />
    </Screen>
  );
}
