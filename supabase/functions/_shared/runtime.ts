// Pieces that depend on the Edge runtime; used only by the index.ts entry points.
import { type BreachCheck, hibpBreachCheck } from './password.ts';

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

export const defer = (work: Promise<unknown>): void => EdgeRuntime.waitUntil(work);

/** BREACH_CHECK=off is for local development and tests only; the default is on. */
export const breachCheckFromEnv = (): BreachCheck =>
  Deno.env.get('BREACH_CHECK') === 'off' ? () => Promise.resolve(false) : hibpBreachCheck();
