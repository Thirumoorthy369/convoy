import { Redirect, useLocalSearchParams } from 'expo-router';

import { LegalScreen } from '@/features/legal/LegalScreen';

export default function LegalRoute() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  if (doc !== 'privacy' && doc !== 'terms') return <Redirect href="/" />;
  return <LegalScreen doc={doc} />;
}
