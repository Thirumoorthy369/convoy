// Two presses for anything that cannot be undone. In-page, so it works the same on every platform.
import { useState } from 'react';

import { Button } from './Button';

import { t } from '@/i18n';

export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button label={label} variant="secondary" onPress={() => setAsking(true)} />;
  return (
    <>
      <Button
        label={confirmLabel}
        variant="danger"
        onPress={() => {
          setAsking(false);
          onConfirm();
        }}
      />
      <Button label={t('confirm.cancel')} variant="ghost" onPress={() => setAsking(false)} />
    </>
  );
}
