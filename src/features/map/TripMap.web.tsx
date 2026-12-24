// The web preview is for development only and has no native map.
import { Banner } from '@/components/Banner';
import { t } from '@/i18n';

export function TripMap(_props: { destination: { latitude: number; longitude: number } | null }) {
  return <Banner kind="info" message={t('map.phoneOnly')} />;
}
