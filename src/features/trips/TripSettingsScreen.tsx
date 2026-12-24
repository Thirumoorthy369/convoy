// S17: what a leader can change about a trip that is still on (F-06).
import { useState } from 'react';

import { updateTrip, type TripSummary } from './api';
import { DestinationPicker, type Pin } from './DestinationPicker';
import { useTripAction } from './queries';
import { useMyTrip } from './TripScreen';

import { AppText } from '@/components/AppText';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Loading } from '@/components/Loading';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { t } from '@/i18n';
import { tripProblems, type TripForm } from '@/lib/validators';

const pinOf = (trip: TripSummary): Pin | null =>
  trip.destination_lat === null || trip.destination_lng === null
    ? null
    : { latitude: trip.destination_lat, longitude: trip.destination_lng };

/** The database reads a point as longitude then latitude. */
const point = (pin: Pin | null) =>
  pin ? `SRID=4326;POINT(${pin.longitude} ${pin.latitude})` : null;

function Form({ trip }: { trip: TripSummary }) {
  const { run, busy, error } = useTripAction();
  const [saved, setSaved] = useState(false);
  const [problems, setProblems] = useState<ReturnType<typeof tripProblems>['problems']>({});
  const [pin, setPin] = useState(pinOf(trip));
  const [form, setForm] = useState<TripForm>({
    name: trip.name,
    destination_label: trip.destination_label ?? '',
    behind_km: String(trip.behind_threshold_m / 1000),
    behind_seconds: String(trip.behind_seconds),
    signal_lost_seconds: String(trip.signal_lost_seconds),
    member_limit: String(trip.member_limit),
  });
  const field = (key: keyof TripForm) => ({
    value: form[key],
    onChangeText: (text: string) => {
      setSaved(false);
      setForm((f) => ({ ...f, [key]: text }));
    },
    error: problems[key] ? t(problems[key]) : null,
  });

  async function save() {
    const checked = tripProblems(form);
    setProblems(checked.problems);
    setSaved(false);
    if (!checked.values) return;
    const { behind_km: km, ...rest } = checked.values;
    await run(
      () =>
        updateTrip(trip.id, {
          ...rest,
          behind_threshold_m: Math.round(km * 1000),
          destination: point(pin),
        }),
      () => setSaved(true),
    );
  }

  return (
    <>
      <TextField label={t('trip.name')} maxLength={60} {...field('name')} />
      <TextField label={t('trip.destination')} maxLength={100} {...field('destination_label')} />
      <DestinationPicker
        value={pin}
        onChange={(next) => {
          setSaved(false);
          setPin(next);
        }}
      />
      <AppText variant="small" muted>
        {t('tripSettings.alerts')}
      </AppText>
      <TextField
        label={t('tripSettings.behindKm')}
        keyboardType="decimal-pad"
        {...field('behind_km')}
      />
      <TextField
        label={t('tripSettings.behindSeconds')}
        keyboardType="number-pad"
        {...field('behind_seconds')}
      />
      <TextField
        label={t('tripSettings.lost')}
        keyboardType="number-pad"
        {...field('signal_lost_seconds')}
      />
      <TextField
        label={t('tripSettings.limit')}
        keyboardType="number-pad"
        {...field('member_limit')}
      />
      {error ? <Banner kind="error" message={error} /> : null}
      {saved ? <Banner kind="info" message={t('profile.saved')} /> : null}
      <Button label={t('tripSettings.save')} loading={busy} onPress={save} />
    </>
  );
}

function Gate({ trip }: { trip: TripSummary }) {
  if (trip.status !== 'planned' && trip.status !== 'active') {
    return <Banner kind="error" message={t('trip.error.state')} />;
  }
  if (trip.role === 'member') return <Banner kind="error" message={t('trip.error.forbidden')} />;
  return <Form trip={trip} />;
}

export function TripSettingsScreen() {
  const { trip, loading, error } = useMyTrip();
  return (
    <Screen back>
      <AppText variant="h1" weight="extrabold" accessibilityRole="header">
        {t('tripSettings.title')}
      </AppText>
      {trip ? <Gate trip={trip} /> : null}
      {!trip && loading ? <Loading /> : null}
      {!trip && !loading ? <Banner kind="error" message={error ?? t('trip.gone')} /> : null}
    </Screen>
  );
}
