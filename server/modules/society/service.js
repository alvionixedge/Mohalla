import crypto from 'node:crypto';
import { config } from '../../config.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { assertLatLng } from '../../lib/validate.js';
import { runOcr } from '../../lib/ocr.js';
import { uploadPrivateDocument, signedReadUrl } from '../../lib/storage.js';
import { defineQueue, registerInlineHandler } from '../../jobs/queue.js';
import * as repo from './repo.js';

const ocrQueue = defineQueue('ocrProcess');

export async function processOcrJob(_jobName, { docId, societyId, userId }) {
  // Placeholder body — actual OCR happens synchronously in submitVerificationDoc
  // for the direct-upload path; this handler exists so a real BullMQ worker
  // process (server/jobs/worker.js) can re-run/retry OCR independently of the
  // request lifecycle when REDIS_URL is configured.
  console.log(`[ocr] processing doc ${docId} for society ${societyId}, user ${userId}`);
}
registerInlineHandler('ocrProcess', processOcrJob);

export async function createSociety(userId, { name, lat, lng, fenceGeoJson, fenceRadiusM, locality }) {
  if (!name) throw badRequest('name is required');
  assertLatLng(lat, lng);
  const id = await repo.insertSociety({
    name, lat, lng, fenceGeoJson,
    fenceRadiusM: fenceRadiusM || config.society.defaultFenceRadiusM,
    locality, createdBy: userId
  });
  return repo.getSociety(id);
}

export async function nearby(lat, lng, radiusM) {
  assertLatLng(lat, lng);
  return repo.nearbySocieties({ lat, lng, radiusM });
}

export async function mine(userId) {
  return repo.mySocieties(userId);
}

export async function getById(id) {
  const society = await repo.getSociety(id);
  if (!society) throw notFound('Society not found');
  return society;
}

async function requireCommitteeRole(societyId, userId) {
  const membership = await repo.getMembership(societyId, userId);
  if (!membership || membership.status !== 'approved' || !['committee', 'admin'].includes(membership.role)) {
    throw forbidden('Only society committee/admin members can do this');
  }
  return membership;
}

// Method A — geo-fence check (spec §3.2). Weak on its own, so it always lands
// in 'pending' for committee confirmation rather than auto-approving.
export async function joinByGeoFence(userId, societyId, { lat, lng, flatNumber }) {
  await getById(societyId);
  assertLatLng(lat, lng, 'lat and lng are required to check the geo-fence');
  const existing = await repo.getMembership(societyId, userId);
  if (existing?.status === 'approved') throw badRequest('Already a member of this society');

  const inside = await repo.isInsideFence(societyId, lat, lng);
  const membership = await repo.upsertMembershipRequest(societyId, userId, {
    status: 'pending',
    verifiedVia: 'geo_fence',
    flatNumber
  });
  return { ...membership, geo_fence_matched: inside, message: 'Submitted for committee review' };
}

// Method B — document OCR upload (spec §3.2). Runs OCR immediately for a
// snappy response, then enqueues the same job for a worker to retry/audit
// when real infra is available; result is always staged for committee review.
export async function submitVerificationDoc(userId, societyId, { buffer, mimeType, flatNumber }) {
  await getById(societyId);
  const docKey = await uploadPrivateDocument(buffer, mimeType, guessExt(mimeType));
  const ocrResult = await runOcr(buffer, mimeType);

  const docId = await repo.insertVerificationDoc({ societyId, userId, docKey, ocrResult });
  await repo.upsertMembershipRequest(societyId, userId, {
    status: 'pending', verifiedVia: 'document_ocr', flatNumber
  });
  await ocrQueue.add('process', { docId, societyId, userId });

  return { doc_id: docId, review_status: 'pending', ocr_result: ocrResult, message: 'Submitted for committee review' };
}

function guessExt(mimeType) {
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/webp') return '.webp';
  if (mimeType === 'application/pdf') return '.pdf';
  return '.jpg';
}

// Method C — admin invite token (spec §3.2). Only the SHA-256 hash is ever stored.
export async function createInvite(userId, societyId, { maxUses, expiresInHours }) {
  await requireCommitteeRole(societyId, userId);
  const raw = `MOH-${crypto.randomBytes(4).toString('hex').toUpperCase()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const tokenHash = crypto.createHash('sha256').update(raw).digest('hex');
  const expiresAt = new Date(Date.now() + (expiresInHours || config.society.inviteDefaultHours) * 3600 * 1000);
  await repo.createInvite({ societyId, issuedBy: userId, tokenHash, maxUses: maxUses || 1, expiresAt });
  return { token: raw, expires_at: expiresAt };
}

export async function redeemInvite(userId, rawToken, flatNumber) {
  if (!rawToken) throw badRequest('invite_token is required');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const societyId = await repo.redeemInvite(tokenHash);
  if (!societyId) throw badRequest('Invite token is invalid, expired, or fully used');
  const membership = await repo.upsertMembershipRequest(societyId, userId, {
    status: 'approved', verifiedVia: 'admin_invite', flatNumber
  });
  return { society_id: societyId, status: membership.status, verified_via: membership.verified_via };
}

export async function listMembers(userId, societyId, status) {
  await requireCommitteeRole(societyId, userId);
  return repo.listMembers(societyId, status);
}

export async function reviewMember(userId, societyId, targetUserId, decision) {
  await requireCommitteeRole(societyId, userId);
  if (!['approved', 'rejected'].includes(decision)) throw badRequest('decision must be approved or rejected');
  const updated = await repo.reviewMembership(societyId, targetUserId, decision);
  if (!updated) throw notFound('Membership request not found');
  return updated;
}

export async function listVerificationDocs(userId, societyId, status) {
  await requireCommitteeRole(societyId, userId);
  const docs = await repo.listVerificationDocs(societyId, status || 'pending');
  return Promise.all(docs.map(async (d) => ({ ...d, doc_signed_url: await signedReadUrl(d.doc_url) })));
}

export async function reviewDocument(userId, societyId, docId, decision) {
  await requireCommitteeRole(societyId, userId);
  if (!['approved', 'rejected'].includes(decision)) throw badRequest('decision must be approved or rejected');
  const doc = await repo.reviewDocument(docId, userId, decision);
  if (!doc) throw notFound('Verification document not found');
  if (decision === 'approved') {
    await repo.reviewMembership(societyId, doc.user_id, 'approved');
  }
  return doc;
}
