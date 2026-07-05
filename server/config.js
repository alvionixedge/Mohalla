import 'dotenv/config';

function bool(v) {
  return String(v || '').toLowerCase() === 'true';
}

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5050', 10),

  databaseUrl: process.env.DATABASE_URL || '',

  redisUrl: process.env.REDIS_URL || '',

  jwt: {
    secret: process.env.JWT_SECRET || crypto_randomFallback(),
    accessTtlSec: parseInt(process.env.JWT_ACCESS_TTL_SEC || '900', 10), // 15 min
    refreshTtlSec: parseInt(process.env.JWT_REFRESH_TTL_SEC || '2592000', 10) // 30 days
  },

  otp: {
    demoMode: !process.env.MSG91_AUTH_KEY && !process.env.TWILIO_ACCOUNT_SID && !process.env.FIREBASE_API_KEY,
    ttlSec: 300,
    msg91: {
      authKey: process.env.MSG91_AUTH_KEY || '',
      templateId: process.env.MSG91_TEMPLATE_ID || '',
      sender: process.env.MSG91_SENDER || 'MOHCON'
    },
    twilio: {
      accountSid: process.env.TWILIO_ACCOUNT_SID || '',
      authToken: process.env.TWILIO_AUTH_TOKEN || '',
      from: process.env.TWILIO_FROM || ''
    },
    firebase: {
      apiKey: process.env.FIREBASE_API_KEY || '',
      authDomain: process.env.FIREBASE_AUTH_DOMAIN || '',
      projectId: process.env.FIREBASE_PROJECT_ID || '',
      appId: process.env.FIREBASE_APP_ID || '',
      messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET || ''
    }
  },

  storage: {
    demoMode: !process.env.R2_ACCOUNT_ID,
    r2: {
      accountId: process.env.R2_ACCOUNT_ID || '',
      accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
      bucket: process.env.R2_BUCKET || 'mohalla-media',
      publicBase: process.env.R2_PUBLIC_BASE || ''
    }
  },

  places: {
    googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || ''
  },

  ocr: {
    googleVisionApiKey: process.env.GOOGLE_VISION_API_KEY || ''
  },

  fcm: {
    projectId: process.env.FCM_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '',
    clientEmail: process.env.FCM_CLIENT_EMAIL || '',
    privateKey: (process.env.FCM_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    vapidKey: process.env.FIREBASE_VAPID_KEY || ''
  },

  corsOrigin: process.env.CORS_ORIGIN || '*',

  geo: {
    resNeighborhood: 8, // ~0.74 km^2, spec primary resolution
    resPrecise: 9,      // ~0.11 km^2, building cluster
    resDistrict: 7,     // ~5.16 km^2, coarse
    defaultRadiusM: 3000
  },

  feed: {
    cacheTtlSec: 45,
    weights: { recency: 0.40, proximity: 0.30, engagement: 0.15, type: 0.10, affinity: 0.05 },
    recencyHalfLifeHours: 6
  },

  society: {
    defaultFenceRadiusM: 150,
    inviteDefaultHours: 168
  }
};

function crypto_randomFallback() {
  // Only used if JWT_SECRET is unset — sessions reset on every boot in that case (documented in .env.example).
  return [...Array(48)].map(() => Math.floor(Math.random() * 36).toString(36)).join('');
}

export function assertProductionConfig() {
  const problems = [];
  if (config.env === 'production') {
    if (!config.databaseUrl) problems.push('DATABASE_URL is required in production');
    if (!config.redisUrl) problems.push('REDIS_URL is required in production');
    if (!process.env.JWT_SECRET) problems.push('JWT_SECRET must be set explicitly in production');
    if (config.storage.demoMode) problems.push('R2 storage env vars are not set — uploads will not persist');
  }
  return problems;
}
