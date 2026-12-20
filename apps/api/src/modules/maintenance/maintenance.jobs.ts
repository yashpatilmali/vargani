// Housekeeping that runs every 2 minutes. These are the only routine cross-mandal queries,
// so each one is marked with tenantBypass() and touches no personal data.
import { trusted } from 'mongoose';
import { tenantBypass } from '../../db/tenant-plugin';
import { getDeps } from '../../deps';
import { getLogger } from '../../lib/logger';
import { DonationModel } from '../../models';

const NOTIFY_GRACE_MS = 2 * 60 * 1000;

/** Re-queues receipt messages that were committed but never queued (for example after a crash). */
export async function sweepPendingNotifications(): Promise<number> {
  const stuck = await DonationModel.find(
    { 'notify.state': 'PENDING', confirmedAt: trusted({ $lt: new Date(Date.now() - NOTIFY_GRACE_MS) }) },
    { _id: 1, mandalId: 1 },
  )
    .comment(tenantBypass('notification sweeper'))
    .limit(500)
    .exec();

  for (const donation of stuck) {
    await getDeps().queues.add(
      'notifications',
      'donor-receipt',
      { mandalId: String(donation.mandalId), donationId: donation.id },
      { jobId: `receipt-${donation.id}` },
    );
    await DonationModel.updateOne(
      { _id: donation._id, mandalId: donation.mandalId, 'notify.state': 'PENDING' },
      { $set: { 'notify.state': 'QUEUED' } },
    ).exec();
  }
  return stuck.length;
}

/** Pending online donations whose payment window passed become EXPIRED. A late payment still confirms. */
export async function expireStalePendingDonations(): Promise<number> {
  const result = await DonationModel.updateMany(
    { status: 'PENDING', expiresAt: trusted({ $lt: new Date() }) },
    { $set: { status: 'EXPIRED' } },
  )
    .comment(tenantBypass('expire pending donations'))
    .exec();
  return result.modifiedCount;
}

export async function processMaintenanceJob(job: { name: string }): Promise<void> {
  if (job.name === 'sweep-notifications') {
    const count = await sweepPendingNotifications();
    if (count) getLogger().info({ count }, 're-queued receipt notifications');
  } else if (job.name === 'expire-pending') {
    const count = await expireStalePendingDonations();
    if (count) getLogger().info({ count }, 'expired stale pending donations');
  }
}
