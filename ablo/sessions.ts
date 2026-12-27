import { SessionIssuer } from '@abloatai/ablo/sessions';
import { schema } from './schema';

/** Without one of these no workspace data can be reached, so nothing is served without it. */
function setting(name: string): string {
   const value = process.env[name];
   if (!value) throw new Error(`${name} is not set. See "Environment" in DEPLOY.md.`);
   return value;
}

/**
 * SERVER-ONLY: it holds the key this app signs with. Every session comes from
 * here, for a person, an agent or the server itself. The agent runtime and the
 * scripts in `db/` import it too, which is why it does not import `server-only`.
 */
export const sessions = SessionIssuer({
   schema,
   project: setting('ABLO_PROJECT'),
   branch: setting('ABLO_BRANCH'),
   issuer: setting('ABLO_ISSUER'),
   audience: setting('ABLO_AUDIENCE'),
   key: setting('ABLO_SIGNING_KEY'),
   // Optional: without it, Ablo's hosted engine.
   baseURL: process.env.ABLO_API_URL,
});
