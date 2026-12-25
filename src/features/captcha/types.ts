import type { CaptchaTheme } from './page';

export type CaptchaWidgetProps = {
  siteKey: string;
  baseUrl: string;
  theme: CaptchaTheme;
  label: string;
  /** A fresh token, or null when the last one is no longer usable. */
  onToken: (token: string | null) => void;
};
