import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { tenantBypass } from '../src/db/tenant-plugin';
import { TenantScopeError } from '../src/lib/errors';
import { CampaignModel, DonationModel, MembershipModel } from '../src/models';
import { createCampaign, createMandal, setupTestApp, type TestContext } from './helpers';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await setupTestApp();
});
afterAll(async () => {
  await ctx.close();
});

describe('tenant plugin', () => {
  it('throws when a tenant query has no mandalId', async () => {
    await expect(DonationModel.find({}).exec()).rejects.toBeInstanceOf(TenantScopeError);
    await expect(DonationModel.findById(new Types.ObjectId()).exec()).rejects.toBeInstanceOf(TenantScopeError);
    await expect(DonationModel.countDocuments({ status: 'SUCCESS' }).exec()).rejects.toBeInstanceOf(TenantScopeError);
    await expect(
      MembershipModel.updateMany({ role: 'VIEWER' }, { $set: { status: 'REMOVED' } }).exec(),
    ).rejects.toBeInstanceOf(TenantScopeError);
    await expect(CampaignModel.deleteMany({}).exec()).rejects.toBeInstanceOf(TenantScopeError);
  });

  it('throws when an aggregate does not start with a mandalId match', async () => {
    await expect(DonationModel.aggregate([{ $match: { status: 'SUCCESS' } }]).exec()).rejects.toBeInstanceOf(
      TenantScopeError,
    );
  });

  it('allows queries that include mandalId', async () => {
    const mandal = await createMandal();
    const campaign = await createCampaign(mandal);
    const found = await CampaignModel.find({ mandalId: mandal._id }).exec();
    expect(found.map((c) => c.id)).toEqual([campaign.id]);
    const viaAnd = await CampaignModel.countDocuments({ $and: [{ mandalId: mandal._id }, { status: 'ACTIVE' }] }).exec();
    expect(viaAnd).toBe(1);
    const agg = await DonationModel.aggregate([{ $match: { mandalId: mandal._id } }, { $count: 'n' }]).exec();
    expect(agg).toEqual([]);
  });

  it('allows an explicit, named bypass for platform jobs', async () => {
    const count = await DonationModel.countDocuments({}).comment(tenantBypass('test')).exec();
    expect(count).toBeGreaterThanOrEqual(0);
    await expect(DonationModel.countDocuments({}).comment('tenant-bypass:').exec()).rejects.toBeInstanceOf(
      TenantScopeError,
    );
  });

  it('blocks NoSQL operator injection through sanitizeFilter', async () => {
    const mandal = await createMandal();
    await createCampaign(mandal);
    // A request body like {"receiptPrefix": {"$ne": null}} must not match every record.
    // sanitizeFilter turns the operator into a plain value, which then fails to cast to a string.
    const injected = JSON.parse('{"$ne": null}');
    await expect(CampaignModel.find({ mandalId: mandal._id, receiptPrefix: injected }).exec()).rejects.toThrow(/Cast to string failed/);
    // A top-level operator such as $where is refused outright.
    await expect(CampaignModel.find(JSON.parse('{"$where": "true"}')).exec()).rejects.toThrow();
  });
});
