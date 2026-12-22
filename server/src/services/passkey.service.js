import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse
} from '@simplewebauthn/server';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { PasskeyChallenge } from '../models/PasskeyChallenge.js';
import { ApiError } from '../utils/ApiError.js';

const CHALLENGE_ISSUER = 'saferoad-passkey';

function relyingParty() {
  const origin = new URL(env.CLIENT_URL.split(',')[0].trim());
  return { origin: origin.origin, rpID: env.WEBAUTHN_RP_ID || origin.hostname };
}

async function signChallenge(userId, challenge, purpose, context = undefined) {
  const tokenId = randomUUID();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  await PasskeyChallenge.deleteMany({ expiresAt: { $lte: new Date() } });
  await PasskeyChallenge.create({ tokenId, userId, purpose, expiresAt });
  return jwt.sign(
    { sub: String(userId), challenge, purpose, jti: tokenId, ...(context ? { context: String(context) } : {}) },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '5m', issuer: CHALLENGE_ISSUER }
  );
}

async function readChallenge(token, purpose, userId, context = undefined) {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: CHALLENGE_ISSUER });
    if (payload.purpose !== purpose || String(payload.sub) !== String(userId) || !payload.challenge || !payload.jti || (context && String(payload.context) !== String(context))) {
      throw new Error('Mismatched passkey challenge');
    }
    const consumed = await PasskeyChallenge.findOneAndUpdate(
      { tokenId: payload.jti, userId, purpose, consumedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { consumedAt: new Date() } },
      { returnDocument: 'before' }
    ).lean();
    if (!consumed) throw new Error('Passkey challenge already used or expired');
    return payload.challenge;
  } catch {
    throw new ApiError(400, 'PASSKEY_CHALLENGE_EXPIRED', 'This device sign-in request expired. Please try again.');
  }
}

function ensureDriver(user) {
  if (!user || user.role !== 'driver' || user.isActive === false) {
    throw new ApiError(403, 'DRIVER_PASSKEY_ONLY', 'Device sign-in is available only for active driver accounts.');
  }
}

function publicCredential(credential) {
  return {
    credentialId: credential.id,
    publicKey: Buffer.from(credential.publicKey).toString('base64url'),
    counter: credential.counter,
    transports: credential.transports || [],
    deviceType: credential.deviceType || 'singleDevice',
    backedUp: Boolean(credential.backedUp),
    name: '',
    createdAt: new Date()
  };
}

export async function listPasskeys(userId) {
  const user = await User.findById(userId).select('+passkeys').lean();
  ensureDriver(user);
  return (user.passkeys || []).map(({ credentialId, name, createdAt, deviceType, backedUp }) => ({
    credentialId,
    name: name || 'Device passkey',
    createdAt,
    deviceType,
    backedUp
  }));
}

export async function makeRegistrationOptions(userId) {
  const user = await User.findById(userId).select('+passkeys').lean();
  ensureDriver(user);
  const { origin, rpID } = relyingParty();
  const options = await generateRegistrationOptions({
    rpName: 'SafeRoad School Transport',
    rpID,
    userName: user.email,
    userDisplayName: user.name,
    userID: new TextEncoder().encode(String(user._id)),
    attestationType: 'none',
    preferredAuthenticatorType: 'localDevice',
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'preferred',
      userVerification: 'required'
    },
    excludeCredentials: (user.passkeys || []).map(({ credentialId, transports }) => ({ id: credentialId, transports }))
  });
  return { options, challengeToken: await signChallenge(user._id, options.challenge, 'registration') };
}

export async function saveRegistration(userId, { challengeToken, credential, name }) {
  const user = await User.findById(userId).select('+passkeys').lean();
  ensureDriver(user);
  const { origin, rpID } = relyingParty();
  const expectedChallenge = await readChallenge(challengeToken, 'registration', user._id);
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: credential,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true
    });
  } catch {
    throw new ApiError(400, 'PASSKEY_REGISTRATION_FAILED', 'Could not verify this device. Try again or use your school sign-in.');
  }
  if (!verification.verified || !verification.registrationInfo) {
    throw new ApiError(400, 'PASSKEY_REGISTRATION_FAILED', 'Could not verify this device. Try again.');
  }

  const savedCredential = publicCredential(verification.registrationInfo.credential);
  const currentPasskeys = user.passkeys || [];
  if (currentPasskeys.some((item) => item.credentialId === savedCredential.credentialId)) {
    throw new ApiError(409, 'PASSKEY_ALREADY_ADDED', 'This device is already set up for driver sign-in.');
  }
  savedCredential.name = String(name || '').trim().slice(0, 60) || 'My phone';
  await User.findByIdAndUpdate(userId, { $set: { passkeys: [...currentPasskeys, savedCredential] } }, { runValidators: true });
  return { credentialId: savedCredential.credentialId, name: savedCredential.name, createdAt: savedCredential.createdAt };
}

export async function makeAuthenticationOptions(email) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+passkeys').lean();
  ensureDriver(user);
  const passkeys = user.passkeys || [];
  if (!passkeys.length) {
    throw new ApiError(404, 'PASSKEY_NOT_SET_UP', 'Set up device sign-in from your Driver Profile after signing in once with your school account.');
  }
  const { rpID } = relyingParty();
  const options = await generateAuthenticationOptions({
    rpID,
    allowCredentials: passkeys.map(({ credentialId, transports }) => ({ id: credentialId, transports })),
    userVerification: 'required'
  });
  return { options, challengeToken: await signChallenge(user._id, options.challenge, 'authentication') };
}

export async function makeTripActionOptions(userId, tripId, action) {
  const user = await User.findById(userId).select('+passkeys').lean();
  ensureDriver(user);
  const passkeys = user.passkeys || [];
  if (!passkeys.length) {
    throw new ApiError(409, 'DRIVER_PASSKEY_SETUP_REQUIRED', 'Set up face, fingerprint, or device PIN in Driver Profile before starting or ending a trip.');
  }
  const { rpID } = relyingParty();
  const options = await generateAuthenticationOptions({
    rpID,
    allowCredentials: passkeys.map(({ credentialId, transports }) => ({ id: credentialId, transports })),
    userVerification: 'required'
  });
  const purpose = action === 'start' ? 'trip_start' : 'trip_complete';
  return { options, challengeToken: await signChallenge(user._id, options.challenge, purpose, tripId) };
}

export async function verifyTripAction({ userId, tripId, action, challengeToken, credential }) {
  const user = await User.findById(userId).select('+passkeys').lean();
  ensureDriver(user);
  const passkey = (user.passkeys || []).find((item) => item.credentialId === credential?.id);
  if (!passkey) throw new ApiError(401, 'PASSKEY_NOT_RECOGNIZED', 'This phone is not set up for your driver account. Set it up in Driver Profile first.');
  const purpose = action === 'start' ? 'trip_start' : 'trip_complete';
  const expectedChallenge = await readChallenge(challengeToken, purpose, user._id, tripId);
  const { origin, rpID } = relyingParty();
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: new Uint8Array(Buffer.from(passkey.publicKey, 'base64url')),
        counter: passkey.counter,
        transports: passkey.transports
      }
    });
  } catch {
    throw new ApiError(401, 'DRIVER_TRIP_CONFIRMATION_FAILED', 'The phone check did not finish. Try the face, fingerprint, or device PIN again.');
  }
  if (!verification.verified) {
    throw new ApiError(401, 'DRIVER_TRIP_CONFIRMATION_FAILED', 'The phone check did not finish. Try again.');
  }
  const updatedPasskeys = (user.passkeys || []).map((item) => item.credentialId === passkey.credentialId
    ? { ...item, counter: verification.authenticationInfo.newCounter }
    : item);
  await User.findByIdAndUpdate(user._id, { $set: { passkeys: updatedPasskeys } });
  return { verified: true };
}

export async function verifyAuthentication({ email, challengeToken, credential }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+passkeys').lean();
  ensureDriver(user);
  if (!user.firebaseUid || !user.isActive) {
    throw new ApiError(403, 'DRIVER_PASSKEY_UNAVAILABLE', 'Sign in once with your school account before using device sign-in.');
  }
  const passkey = (user.passkeys || []).find((item) => item.credentialId === credential?.id);
  if (!passkey) throw new ApiError(401, 'PASSKEY_NOT_RECOGNIZED', 'This device is not set up for this driver account.');
  const { origin, rpID } = relyingParty();
  const expectedChallenge = await readChallenge(challengeToken, 'authentication', user._id);
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId,
        publicKey: new Uint8Array(Buffer.from(passkey.publicKey, 'base64url')),
        counter: passkey.counter,
        transports: passkey.transports
      }
    });
  } catch {
    throw new ApiError(401, 'PASSKEY_SIGN_IN_FAILED', 'Device sign-in did not work. Try again or use your school sign-in.');
  }
  if (!verification.verified) throw new ApiError(401, 'PASSKEY_SIGN_IN_FAILED', 'Device sign-in did not work. Try again.');

  const updatedPasskeys = (user.passkeys || []).map((item) => item.credentialId === passkey.credentialId
    ? { ...item, counter: verification.authenticationInfo.newCounter }
    : item);
  await User.findByIdAndUpdate(user._id, { $set: { passkeys: updatedPasskeys } });
  const { getFirebaseAdminAuth } = await import('./firebase-admin.js');
  const customToken = await getFirebaseAdminAuth().createCustomToken(String(user.firebaseUid));
  return { customToken };
}

export async function removePasskey(userId, credentialId) {
  const user = await User.findById(userId).select('+passkeys').lean();
  ensureDriver(user);
  const passkeys = user.passkeys || [];
  if (!passkeys.some((item) => item.credentialId === credentialId)) {
    throw new ApiError(404, 'PASSKEY_NOT_FOUND', 'Device sign-in was not found.');
  }
  await User.findByIdAndUpdate(userId, { $set: { passkeys: passkeys.filter((item) => item.credentialId !== credentialId) } });
  return { removed: true };
}
