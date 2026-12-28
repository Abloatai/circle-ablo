/** Reads the settings when the server starts, so that a missing one stops it here and not at the first request. */
export async function register() {
   if (process.env.NEXT_RUNTIME === 'nodejs') await import('./ablo/sessions');
}
