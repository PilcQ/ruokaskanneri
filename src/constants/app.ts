import Constants from 'expo-constants';

/**
 * Display name of the app. Comes from app.json ("expo.name"), so renaming the app means changing
 * only that one field. "Ruokavahti" is a working name and may still change.
 */
export const APP_NAME: string = Constants.expoConfig?.name ?? 'Ruokavahti';
