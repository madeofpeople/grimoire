// Profile persistence for PocketBase user settings.
// Stores the default observation place as a GeoNames city ID in the user record.

import { pb } from './pb';
import { resolvePlace } from './observation-place';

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

/**
 * Save the default observation place for the current user.
 * Validates the city ID by looking it up in the cities dataset.
 * Warns and does not persist if the city ID is invalid.
 */
export async function saveDefaultObservationPlace(cityId: string): Promise<void> {
  if (!pb.authStore.isValid || !pb.authStore.record) {
    throw new Error('Not authenticated');
  }

  // Validate the city ID by looking it up. The browser cannot read the
  // GeoNames dataset directly, so resolvePlace asks the server for the record.
  const lookup = await resolvePlace(cityId);

  if (!lookup.ok) {
    if (lookup.reason === 'unavailable') {
      throw new Error('City lookup is unavailable. Check the server setup.');
    }
    console.warn('Invalid city ID for default observation place:', cityId);
    // Don't persist invalid city ID
    return;
  }

  try {
    await pb.collection('users').update(pb.authStore.record.id, {
      default_observation_place: cityId,
    });
  } catch (error) {
    console.error('Unable to save default observation place:', error);
    throw new Error('Failed to save default observation place');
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
