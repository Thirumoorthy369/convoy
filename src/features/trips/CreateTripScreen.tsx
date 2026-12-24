// S11: name, destination (words and an optional map pin) and an optional start time.
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { createTrip } from './api';
import { DateTimeField } from './DateTimeField';
import { DestinationPicker, type Pin } from './DestinationPicker';
import { useTripAction } from './queries';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { t } from '@/i18n';
import { TripName } from '@/lib/validators';

export function CreateTripScreen() {
  const router = useRouter();
  const { run, busy, error } = useTripAction();
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [pin, setPin] = useState<Pin | null>(null);
  const [startAt, setStartAt] = useState<Date | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  async function submit() {
    const parsed = TripName.safeParse(name);
    setNameError(parsed.success ? null : t('trip.nameRule'));
    if (!parsed.success) return;
    await run(
      () => createTrip(parsed.data, destination.trim(), pin, startAt),
      (id) => router.replace(`/trip/${id}`),
    );
  }

  return (
    <Screen back>
      <AppText variant="h1" weight="extrabold" accessibilityRole="header">
        {t('trip.createTitle')}
      </AppText>
      <TextField
        label={t('trip.name')}
        value={name}
        onChangeText={setName}
        error={nameError}
        maxLength={60}
      />
      <TextField
        label={t('trip.destination')}
        value={destination}
        onChangeText={setDestination}
        maxLength={100}
      />
      <DestinationPicker value={pin} onChange={setPin} />
      <DateTimeField value={startAt} onChange={setStartAt} />
      {error ? <Banner kind="error" message={error} /> : null}
      <Button label={t('trip.create')} loading={busy} onPress={submit} />
    </Screen>
  );
}
