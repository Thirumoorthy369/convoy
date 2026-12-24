import type { Failure } from '@/features/auth/api';
import { errorText } from '@/features/auth/common';
import { t, type StringKey } from '@/i18n';

const MESSAGES = new Map<string, StringKey>([
  ['INVITE_INVALID', 'trip.error.invite'],
  ['PHOTO_FAILED', 'profile.error.photo'],
  ['TRIP_FULL', 'trip.error.full'],
  ['FORBIDDEN', 'trip.error.forbidden'],
  ['TWOFA_REQUIRED', 'trip.error.forbidden'],
  ['TOO_MANY_INVITES', 'trip.error.invites'],
  ['WRONG_STATE', 'trip.error.state'],
  ['NOT_A_MEMBER', 'trip.error.member'],
  ['OWNER_MUST_TRANSFER', 'trip.error.owner'],
]);

export function tripErrorText(failure: Failure): string {
  // the database functions do not say how long to wait
  if (failure.code === 'RATE_LIMITED' && !failure.retryAfter) return t('trip.error.limit');
  const key = MESSAGES.get(failure.code);
  return key ? t(key) : errorText(failure);
}
