// Notification jobs. Phase 1 only records that a donor receipt would be sent:
// the WhatsApp, SMS and email providers, retries and delivery logs arrive in Phase 4.
import { Types } from 'mongoose';
import { getLogger } from '../../lib/logger';
import { DonationModel } from '../../models';

export async function processNotificationJob(job: { name: string; data: Record<string, unknown> }): Promise<void> {
  if (job.name !== 'donor-receipt') {
    getLogger().warn({ job: job.name }, 'unknown notification job');
    return;
  }
  const mandalId = new Types.ObjectId(String(job.data.mandalId));
  const donationId = new Types.ObjectId(String(job.data.donationId));
  const donation = await DonationModel.findOne({ _id: donationId, mandalId }).exec();
  if (!donation || donation.notify?.state === 'DONE') return;

  getLogger().info(
    { receiptNo: donation.receipt?.number, lang: donation.donor?.lang },
    'donor receipt message (console only until Phase 4)',
  );
  await DonationModel.updateOne(
    { _id: donationId, mandalId },
    { $set: { 'notify.state': 'DONE', 'notify.lastAttemptAt': new Date() } },
  ).exec();
}
