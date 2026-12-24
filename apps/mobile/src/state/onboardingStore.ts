import { create } from 'zustand';
import type { UnitSystem } from '@gym/shared';
import { getLocalUser, isNewUser } from '../db/repositories/user';
import { getSettings } from './settingsStore';

/**
 * First launch (task 30). `welcome` says whether the root layout shows the welcome pages instead of the tabs.
 * `next` is a route to open on top of the tabs once the pages are gone ("Make me a plan").
 */
interface OnboardingState {
  welcome: boolean;
  next: string | null;
  /** The unit already chosen on the pages (the app was closed half-way); null = not chosen yet. */
  unit: UnitSystem | null;
}

export const useOnboardingStore = create<OnboardingState>()(() => ({ welcome: false, next: null, unit: null }));

/**
 * Called at startup. A new user gets the pages. Someone who updated the app with data already in it never does:
 * they are marked as done here, quietly. Returns whether the pages show.
 */
export async function settleOnboarding(): Promise<boolean> {
  const { onboarded_at, update } = getSettings();
  if (onboarded_at !== null) {
    useOnboardingStore.setState({ welcome: false });
    return false;
  }
  const welcome = await isNewUser();
  if (!welcome) await update({ onboarded_at: Date.now() });
  const user = await getLocalUser();
  useOnboardingStore.setState({ welcome, next: null, unit: user && user.created_at !== user.updated_at ? user.unit_system : null });
  return welcome;
}

/** The pages count as done from now on (Skip, or a choice under way). Safe to call twice. */
export async function completeOnboarding(): Promise<void> {
  const { onboarded_at, update } = getSettings();
  if (onboarded_at === null) await update({ onboarded_at: Date.now() });
}

/** Closes the pages; the tabs appear and, when given, `next` opens on top of them. */
export function leaveWelcome(next: string | null = null): void {
  useOnboardingStore.setState({ welcome: false, next });
}

/** US, Liberia and Myanmar use pounds. Takes a locale tag such as "en-US" or "my_MM". */
export function defaultUnitForLocale(locale: string | null | undefined): UnitSystem {
  const region = /[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(locale ?? '')?.[1]?.toUpperCase();
  return region === 'US' || region === 'LR' || region === 'MM' ? 'imperial' : 'metric';
}

/** The phone's region, from Intl. Falls back to kg. */
export function defaultUnitForPhone(): UnitSystem {
  try {
    return defaultUnitForLocale(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return 'metric';
  }
}
