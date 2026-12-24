// The web preview is for development only and has no native map.
import { Banner } from '@/components/Banner';
import { t } from '@/i18n';

export type Pin = { latitude: number; longitude: number };

export function DestinationPicker(_props: {
  value: Pin | null;
  onChange: (value: Pin | null) => void;
}) {
  return <Banner kind="info" message={t('pin.phoneOnly')} />;
}
