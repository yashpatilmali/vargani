// Writes to the append-only audit log. Call it for every sensitive action
// (spec "Ledger rules": the Owner can see this log for their mandal).
import type { Types } from 'mongoose';
import { AuditLogModel } from '../../models';
import type { Actor } from '../../repositories/tenant-context';

export interface AuditEntry {
  mandalId?: Types.ObjectId | null;
  actor: Actor;
  action: string;
  target?: { type: string; id: string };
  reason?: string;
  changes?: { before?: unknown; after?: unknown };
  meta?: { ip?: string; userAgent?: string; supportSessionId?: Types.ObjectId };
}

export async function writeAudit(entry: AuditEntry): Promise<void> {
  await AuditLogModel.create({
    mandalId: entry.mandalId ?? null,
    actor: { type: entry.actor.type, id: entry.actor.id, name: entry.actor.name ?? '', role: entry.actor.role ?? '' },
    action: entry.action,
    target: entry.target ?? { type: '', id: '' },
    reason: entry.reason ?? '',
    changes: entry.changes ?? {},
    meta: entry.meta ?? {},
  });
}
