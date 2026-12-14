import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/** Only the native app buzzes. Mobile Safari has no vibration API, so the web build stays silent. */
const native = Capacitor.isNativePlatform();

const report = (err: unknown): void => console.warn('Haptics unavailable', err);

/** A firm tap when a job step is done. */
export function buzzStep(): void {
  if (native) Haptics.impact({ style: ImpactStyle.Medium }).catch(report);
}

/** The success pattern when the whole job is done and a sticker lands. */
export function buzzJobDone(): void {
  if (native) Haptics.notification({ type: NotificationType.Success }).catch(report);
}
