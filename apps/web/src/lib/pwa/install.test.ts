import { describe, expect, it } from 'vitest';
import {
  isDismissedRecently,
  isEngaged,
  isIOS,
  planInstall,
  readDismissal,
  readVisits,
  type InstallEnvironment,
} from './install';

const base: InstallEnvironment = {
  installed: false,
  ios: false,
  hasNativePrompt: true,
  dismissedRecently: false,
  engaged: true,
};
const env = (o: Partial<InstallEnvironment>): InstallEnvironment => ({ ...base, ...o });

describe('isIOS', () => {
  it('detects iPhone, iPad and an iPad posing as a Mac, but not a real Mac', () => {
    expect(isIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari', 5)).toBe(true);
    expect(isIOS('Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X)', 5)).toBe(true);
    // iPadOS 13+ se identifica como Mac pero es táctil.
    expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari', 5)).toBe(true);
    expect(isIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari', 0)).toBe(false);
  });

  it('does not flag Android or desktop browsers', () => {
    expect(isIOS('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/124 Mobile Safari/537.36', 5)).toBe(false);
    expect(isIOS('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124', 0)).toBe(false);
  });
});

describe('planInstall', () => {
  it('offers the native prompt on Android/Chrome once the browser says it is installable', () => {
    expect(planInstall(env({}))).toBe('native');
    expect(planInstall(env({ hasNativePrompt: false }))).toBe('none');
  });

  it('shows the Share-menu steps on iPhone/iPad, where there is no native prompt', () => {
    expect(planInstall(env({ ios: true, hasNativePrompt: false }))).toBe('ios');
    expect(planInstall(env({ ios: true, hasNativePrompt: true }))).toBe('ios');
  });

  it('never bothers before the person is engaged', () => {
    expect(planInstall(env({ engaged: false }))).toBe('none');
    expect(planInstall(env({ ios: true, engaged: false }))).toBe('none');
  });

  it('never offers if already installed or recently dismissed', () => {
    for (const ios of [false, true]) {
      expect(planInstall(env({ ios, installed: true }))).toBe('none');
      expect(planInstall(env({ ios, dismissedRecently: true }))).toBe('none');
    }
  });
});

describe('visits', () => {
  it('requires at least two visits before inviting', () => {
    expect(isEngaged(0)).toBe(false);
    expect(isEngaged(1)).toBe(false);
    expect(isEngaged(2)).toBe(true);
    expect(isEngaged(10)).toBe(true);
  });

  it('reads the stored counter tolerating garbage', () => {
    expect(readVisits(null)).toBe(0);
    expect(readVisits('')).toBe(0);
    expect(readVisits('3')).toBe(3);
    expect(readVisits('abc')).toBe(0);
    expect(readVisits('-4')).toBe(0);
    expect(readVisits('NaN')).toBe(0);
  });
});

describe('dismissal', () => {
  const day = 24 * 3600 * 1000;
  const t0 = 1_800_000_000_000;

  it('does not insist for 14 days, then it does', () => {
    expect(isDismissedRecently(null, t0)).toBe(false);
    expect(isDismissedRecently(t0, t0 + 13 * day)).toBe(true);
    expect(isDismissedRecently(t0, t0 + 14 * day)).toBe(false);
    expect(isDismissedRecently(t0, t0 + 30 * day)).toBe(false);
  });

  it('ignores a dismissal date in the future (clock changes / tampering)', () => {
    expect(isDismissedRecently(t0 + 5 * day, t0)).toBe(false);
  });

  it('reads the stored timestamp tolerating garbage', () => {
    expect(readDismissal(null)).toBeNull();
    expect(readDismissal('')).toBeNull();
    expect(readDismissal('abc')).toBeNull();
    expect(readDismissal('0')).toBeNull();
    expect(readDismissal('-5')).toBeNull();
    expect(readDismissal(String(t0))).toBe(t0);
  });
});
