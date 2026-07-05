import { createRemoteJWKSet, jwtVerify } from 'jose';
import { config } from '../config.js';
import { badRequest } from './errors.js';

// Verifies a Firebase phone-auth ID token purely by checking its signature
// against Google's public JWKS — no firebase-admin SDK / service account
// needed for verification (spec §1.2, .env.example comment).
const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

export async function verifyFirebaseIdToken(idToken) {
  if (!config.otp.firebase.projectId) {
    throw badRequest('Firebase phone auth is not configured on this server');
  }
  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, JWKS, {
      issuer: `https://securetoken.google.com/${config.otp.firebase.projectId}`,
      audience: config.otp.firebase.projectId
    }));
  } catch (err) {
    throw badRequest(`Invalid Firebase ID token: ${err.message}`);
  }
  if (!payload.phone_number) {
    throw badRequest('Firebase ID token has no verified phone number');
  }
  return { phone: payload.phone_number, firebaseUid: payload.sub };
}
