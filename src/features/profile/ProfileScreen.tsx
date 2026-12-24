// S20: what riders of your trips see (name, vehicle, photo) and your own emergency contact (F-05).
import { useState } from 'react';
import { View } from 'react-native';

import { pickPhoto, removeAvatar, saveProfile, uploadAvatar, type Profile } from './api';
import { useAvatarUrls, useProfile } from './queries';

import { AppText } from '@/components/AppText';
import { Avatar } from '@/components/Avatar';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { ConfirmButton } from '@/components/ConfirmButton';
import { Loading } from '@/components/Loading';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { useAuth } from '@/features/auth/AuthProvider';
import { useTripAction } from '@/features/trips/queries';
import { t } from '@/i18n';
import { profileProblems, type ProfileForm } from '@/lib/validators';

function Photo({ profile }: { profile: Profile }) {
  const { userId } = useAuth();
  const urls = useAvatarUrls([profile.avatar_path]);
  const { run, busy, error } = useTripAction();

  const choose = async () => {
    const photo = await pickPhoto().catch(() => null);
    if (photo) await run(() => uploadAvatar(userId!, photo));
  };

  return (
    <View style={{ gap: 10, alignItems: 'center' }}>
      <Avatar
        name={profile.display_name}
        url={profile.avatar_path ? urls[profile.avatar_path] : undefined}
        size={96}
        label={t('profile.yourPhoto')}
      />
      {error ? <Banner kind="error" message={error} /> : null}
      <Button label={t('profile.choose')} variant="secondary" loading={busy} onPress={choose} />
      {profile.avatar_path ? (
        <ConfirmButton
          label={t('profile.removePhoto')}
          confirmLabel={t('profile.confirmRemovePhoto')}
          onConfirm={() => void run(() => removeAvatar(userId!, profile.avatar_path!))}
        />
      ) : null}
    </View>
  );
}

function Details({ profile }: { profile: Profile }) {
  const { userId } = useAuth();
  const { run, busy, error } = useTripAction();
  const [saved, setSaved] = useState(false);
  const [problems, setProblems] = useState<ReturnType<typeof profileProblems>['problems']>({});
  const [form, setForm] = useState<ProfileForm>({
    display_name: profile.display_name,
    vehicle_label: profile.vehicle_label ?? '',
    emergency_contact_name: profile.emergency_contact_name ?? '',
    emergency_contact_phone: profile.emergency_contact_phone ?? '',
  });
  const field = (key: keyof ProfileForm) => ({
    value: form[key],
    onChangeText: (text: string) => {
      setSaved(false);
      setForm((f) => ({ ...f, [key]: text }));
    },
    error: problems[key] ? t(problems[key]) : null,
  });

  async function save() {
    const checked = profileProblems(form);
    setProblems(checked.problems);
    setSaved(false);
    if (checked.values) {
      await run(
        () => saveProfile(userId!, checked.values!),
        () => setSaved(true),
      );
    }
  }

  return (
    <>
      <TextField label={t('field.name')} maxLength={40} {...field('display_name')} />
      <TextField label={t('profile.vehicle')} maxLength={40} {...field('vehicle_label')} />
      <AppText variant="small" muted>
        {t('profile.contactText')}
      </AppText>
      <TextField
        label={t('profile.contactName')}
        maxLength={60}
        {...field('emergency_contact_name')}
      />
      <TextField
        label={t('profile.contactPhone')}
        maxLength={16}
        keyboardType="phone-pad"
        {...field('emergency_contact_phone')}
      />
      {error ? <Banner kind="error" message={error} /> : null}
      {saved ? <Banner kind="info" message={t('profile.saved')} /> : null}
      <Button label={t('profile.save')} loading={busy} onPress={save} />
    </>
  );
}

export function ProfileScreen() {
  const profile = useProfile();
  return (
    <Screen back>
      <AppText variant="h1" weight="extrabold" accessibilityRole="header">
        {t('profile.title')}
      </AppText>
      {profile.data ? (
        <>
          <Photo profile={profile.data} />
          <Details profile={profile.data} />
        </>
      ) : null}
      {!profile.data && profile.error ? (
        <>
          <Banner kind="error" message={profile.error} />
          <Button label={t('common.retry')} variant="secondary" onPress={profile.retry} />
        </>
      ) : null}
      {!profile.data && !profile.error ? <Loading /> : null}
    </Screen>
  );
}
