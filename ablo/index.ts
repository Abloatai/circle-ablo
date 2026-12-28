import 'server-only';
import Ablo from '@abloatai/ablo';
import type { SyncGroupInput } from '@abloatai/ablo/schema';
import { schema } from './schema';
import { sessions } from './sessions';

type Operation = `${keyof typeof schema.models}.${'read' | 'create' | 'update' | 'delete'}`;

/**
 * What the server writes itself: runs, reviews and what GitHub reports. It
 * reaches only the rows of the groups it is given, so a request for one
 * workspace cannot touch another's.
 */
export function serverClient(can: readonly Operation[], groups: readonly SyncGroupInput[]) {
   return Ablo({
      schema,
      baseURL: process.env.ABLO_API_URL,
      transport: 'http',
      session: () => sessions.create({ service: { id: 'circle' }, can, groups }),
   });
}
