// Importing this file registers every model with Mongoose (needed before syncing indexes).
// Platform collections
export * from './user.model';
export * from './staff-user.model';
export * from './session.model';
export * from './mandal.model';
export * from './plan.model';
export * from './platform-counter.model';
export * from './message-template.model';
export * from './push-subscription.model';
export * from './announcement.model';
export * from './feature-flag.model';
export * from './webhook-event.model';
export * from './support-session.model';
export * from './audit-log.model';
export * from './notification-log.model';
// Tenant collections (mandalId + tenant plugin)
export * from './membership.model';
export * from './campaign.model';
export * from './campaign-stats.model';
export * from './counter.model';
export * from './donor.model';
export * from './donation.model';
export * from './cash-handover.model';
export * from './qr-code.model';
export * from './gateway-account.model';
export * from './subscription.model';
export * from './invoice.model';
export * from './reconciliation-report.model';
export * from './privacy-request.model';
