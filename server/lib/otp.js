import crypto from 'node:crypto';
import { config } from '../config.js';
import { getRedis } from './redis.js';
import { badRequest, tooMany } from './errors.js';

const redis = getRedis();

function otpKey(phone) {
  return `otp:${phone}`;
}
function rateKey(phone) {
  return `otp:rate:${phone}`;
}

function generateCode() {
  if (config.otp.demoMode) return '123456';
  return String(crypto.randomInt(100000, 999999));
}

export async function requestOtp(phone) {
  const attempts = await redis.incr(rateKey(phone));
  if (attempts === 1) await redis.expire(rateKey(phone), 3600);
  if (attempts > 5) throw tooMany('Too many OTP requests for this number — try again in an hour');

  const code = generateCode();
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  await redis.setex(otpKey(phone), config.otp.ttlSec, hash);

  if (config.otp.demoMode) {
    console.log(`[otp][demo mode] code for ${phone}: ${code}`);
    return { sent: true, demoMode: true, demoCode: code };
  }

  if (config.otp.msg91.authKey) {
    await sendViaMsg91(phone, code);
  } else if (config.otp.twilio.accountSid) {
    await sendViaTwilio(phone, code);
  }
  // Firebase phone auth sends+verifies client-side (see verifyOtp), nothing to send server-side here.

  return { sent: true, demoMode: false };
}

export async function verifyOtp(phone, code) {
  const stored = await redis.get(otpKey(phone));
  if (!stored) throw badRequest('OTP expired or was never requested — request a new one');
  const hash = crypto.createHash('sha256').update(String(code)).digest('hex');
  if (hash !== stored) throw badRequest('Incorrect OTP');
  await redis.del(otpKey(phone));
  return true;
}

async function sendViaMsg91(phone, code) {
  const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(config.otp.msg91.templateId)}&mobile=${encodeURIComponent(phone)}&otp=${code}&sender=${encodeURIComponent(config.otp.msg91.sender)}`;
  const res = await fetch(url, { method: 'POST', headers: { authkey: config.otp.msg91.authKey } });
  if (!res.ok) throw new Error(`MSG91 send failed: ${res.status} ${await res.text()}`);
}

async function sendViaTwilio(phone, code) {
  const { accountSid, authToken, from } = config.otp.twilio;
  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const body = new URLSearchParams({ To: phone, From: from, Body: `Your Mohalla Connect code is ${code}` });
  const auth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!res.ok) throw new Error(`Twilio send failed: ${res.status} ${await res.text()}`);
}
