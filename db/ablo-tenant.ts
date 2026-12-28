import Ablo from '@abloatai/ablo';
import { schema } from '../ablo/schema';
import { sessions } from '../ablo/sessions';

/**
 * The id of the Ablo organization this app belongs to, which every synced row
 * carries in `ablo_tenant_id`. It is asked for rather than configured, because
 * a wrong value is invisible: the rows land and never appear in the app.
 */
export async function abloTenantId(): Promise<string> {
   const ablo = Ablo({
      schema,
      baseURL: process.env.ABLO_API_URL,
      transport: 'http',
      session: () => sessions.create({ service: { id: 'circle-setup' }, can: ['label.read'] }),
   });
   await ablo.ready();
   const tenant = ablo.identity?.organizationId;
   if (!tenant) throw new Error('Ablo did not say which organization this app belongs to');
   return tenant;
}
