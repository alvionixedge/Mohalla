import { SignJWT, importPKCS8 } from 'jose';
import { config } from '../config.js';

let cachedAccessToken = null; // { token, expiresAt }

// Mints an OAuth2 access token for FCM HTTP v1 by self-signing a JWT bearer
// assertion with the service-account private key — avoids depending on the
// full firebase-admin SDK for a single REST call.
async function getAccessToken() {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 30_000) {
    return cachedAccessToken.token;
  }
  const key = await importPKCS8(config.fcm.privateKey, 'RS256');
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(config.fcm.clientEmail)
    .setSubject(config.fcm.clientEmail)
    .setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    })
  });
  if (!res.ok) throw new Error(`FCM token exchange failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  cachedAccessToken = { token: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

export function fcmConfigured() {
  return Boolean(config.fcm.projectId && config.fcm.clientEmail && config.fcm.privateKey);
}

export async function sendPush(fcmToken, { title, body, data = {} }) {
  if (!fcmConfigured()) {
    console.log(`[fcm] not configured — skipping push "${title}" to ${fcmToken.slice(0, 12)}...`);
    return { skipped: true };
  }
  const accessToken = await getAccessToken();
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${config.fcm.projectId}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token: fcmToken,
        notification: { title, body },
        data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)]))
      }
    })
  });
  if (!res.ok) {
    const text = await res.text();
    console.error('[fcm] send failed', res.status, text);
    return { skipped: false, error: true, status: res.status };
  }
  return { skipped: false, error: false };
}
