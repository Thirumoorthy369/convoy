import * as ScreenCapture from 'expo-screen-capture';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { Failure } from './api';

import { t } from '@/i18n';

export function errorText(failure: Failure): string {
  switch (failure.code) {
    case 'NETWORK':
      return t('error.network');
    case 'INVALID_LOGIN':
      return t('login.failed');
    case 'RATE_LIMITED':
      return t('error.rateLimited', { seconds: failure.retryAfter ?? 60 });
    case 'OTP_INVALID':
      return failure.attemptsLeft
        ? t('otp.attemptsLeft', { count: failure.attemptsLeft })
        : t('error.code');
    case 'CAPTCHA_FAILED':
      return t('error.captcha');
    case 'VALIDATION_FAILED':
      return failure.message ?? t('error.generic');
    default:
      return t('error.generic');
  }
}

/** Seconds counting down to zero; `restart` sets a new starting value. */
export function useCountdown(initial: number): [number, (seconds: number) => void] {
  const [until, setUntil] = useState(() => Date.now() + initial * 1000);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const restart = useCallback((seconds: number) => {
    setNow(Date.now());
    setUntil(Date.now() + seconds * 1000);
  }, []);
  return [Math.max(0, Math.ceil((until - now) / 1000)), restart];
}

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** FLAG_SECURE on screens with passwords or codes (M-09): no screenshots or recents preview. */
export function useSecureScreen(): void {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    void ScreenCapture.preventScreenCaptureAsync();
    return () => {
      void ScreenCapture.allowScreenCaptureAsync();
    };
  }, []);
}

export type PendingSignup = {
  email: string;
  password: string;
  displayName: string;
  requestId: string;
};

// Held in memory only: never in route params or storage, where a password could be read back.
let pending: PendingSignup | null = null;
export const pendingSignup = {
  get: () => pending,
  set: (value: PendingSignup) => {
    pending = value;
  },
  clear: () => {
    pending = null;
  },
};

// A message for the log-in screen after the session ended, read once.
let notice: 'locked' | null = null;
export const authNotice = {
  set: (value: 'locked') => {
    notice = value;
  },
  take: () => {
    const value = notice;
    notice = null;
    return value;
  },
};

// Set by sign-up so the home screen opens first-run setup once.
let firstRun = false;
export const onboarding = {
  request: () => {
    firstRun = true;
  },
  take: () => {
    const value = firstRun;
    firstRun = false;
    return value;
  },
};
