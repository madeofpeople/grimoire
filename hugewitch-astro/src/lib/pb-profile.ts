// Profile persistence for PocketBase user settings.
// Stores the default observation place as a GeoNames city ID in the user record.

import { pb } from './pb';

/**
 * Fetch the current user's default observation place.
 * Returns the GeoNames city ID, or null if not set / unavailable.
 */
export async function fetchDefaultObservationPlace(): Promise<string | null> {
  if (!pb.authStore.isValid || !pb.authStore.record) {
    return null;
  }
  try {
    // Refresh the user record to get the latest data
    const record = await pb.collection('users').getOne(pb.authStore.record.id);
    const cityId = (record as Record<string, unknown>).default_observation_place as string | undefined;
    if (cityId && typeof cityId === 'string' && cityId.trim() !== '') {
      return cityId;
    }
    return null;
  } catch (error) {
    console.warn('Unable to fetch default observation place:', error);
    return null;
  }
}

export type WeekStart = 'sunday' | 'monday';

/**
 * Fetch the current user's calendar week start. Defaults to Sunday.
 */
export async function fetchWeekStart(): Promise<WeekStart> {
  if (!pb.authStore.isValid || !pb.authStore.record) {
    return 'sunday';
  }
  try {
    const record = await pb.collection('users').getOne(pb.authStore.record.id);
    const value = (record as Record<string, unknown>).week_start;
    return value === 'monday' ? 'monday' : 'sunday';
  } catch (error) {
    console.warn('Unable to fetch week start:', error);
    return 'sunday';
  }
}

/**
 * Persist the current user's calendar week start.
 */
export async function updateWeekStart(weekStart: WeekStart): Promise<void> {
  if (!pb.authStore.isValid || !pb.authStore.record) {
    throw new Error('Not authenticated');
  }
  try {
    await pb.collection('users').update(pb.authStore.record.id, { week_start: weekStart });
  } catch (error) {
    console.error('Unable to update week start:', error);
    throw new Error('Failed to update week start');
  }
}

/**
 * Change the current user's password.
 * PocketBase requires the current password to authorize the change.
 */
export async function changePassword(
  oldPassword: string,
  newPassword: string,
): Promise<void> {
  if (!pb.authStore.isValid || !pb.authStore.record) {
    throw new Error('Not authenticated');
  }
  try {
    await pb.collection('users').update(pb.authStore.record.id, {
      oldPassword,
      password: newPassword,
      passwordConfirm: newPassword,
    });
  } catch (error) {
    console.error('Unable to change password:', error);
    throw new Error('Failed to change password');
  }
}
