import bcrypt from "bcryptjs";
import type { UserPublicProfile } from "@twiggy-genie/shared";
import { ERROR_CODES } from "@twiggy-genie/shared";
import { env } from "../../config/env.js";
import {
  createRefreshToken,
  createUser,
  deleteUserById,
  findRefreshToken,
  findUserByEmail,
  findUserById,
  pruneExpiredRefreshTokens,
  revokeAllUserRefreshTokens,
  revokeRefreshToken,
  updateUserPasswordHash,
  updateUserSafetyProfile,
  type UserRecord,
} from "../../models/index.js";
import { AppError } from "../../utils/app-error.js";
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../../utils/jwt.js";

function toPublicProfile(user: UserRecord): UserPublicProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    safetyProfile: {
      allergies: user.safetyProfile.allergies,
      dietaryPreferences: user.safetyProfile.dietaryPreferences,
      budgetCapAmount: user.safetyProfile.budgetCapAmount,
      budgetCurrency: user.safetyProfile.budgetCurrency,
      blockUnknownAllergens: user.safetyProfile.blockUnknownAllergens,
    },
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function issueTokenPair(user: UserRecord) {
  pruneExpiredRefreshTokens();
  const accessToken = signAccessToken({
    id: user.id,
    email: user.email,
    role: user.role,
  });
  const refresh = signRefreshToken(user.id);
  createRefreshToken({
    userId: user.id,
    jti: refresh.jti,
    tokenHash: hashToken(refresh.token),
    expiresAt: refresh.expiresAt,
  });

  return {
    accessToken,
    refreshToken: refresh.token,
    user: toPublicProfile(user),
  };
}

export async function registerUser(input: {
  email: string;
  password: string;
  name: string;
  safetyProfile?: {
    allergies?: string[];
    dietaryPreferences?: string[];
    budgetCapAmount?: number | null;
    budgetCurrency?: string | null;
    blockUnknownAllergens?: boolean;
  };
}) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = findUserByEmail(normalizedEmail);
  if (existing) {
    throw new AppError(409, ERROR_CODES.CONFLICT, "An account with this email already exists.");
  }

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_SALT_ROUNDS);
  const user = createUser({
    email: normalizedEmail,
    passwordHash,
    name: input.name,
    role: "user",
    safetyProfile: input.safetyProfile,
  });

  return issueTokenPair(user);
}

export async function loginUser(input: { email: string; password: string }) {
  const user = findUserByEmail(input.email);
  if (!user) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Invalid email or password.");
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Invalid email or password.");
  }

  return issueTokenPair(user);
}

export async function rotateRefreshToken(rawToken: string) {
  let payload;
  try {
    payload = verifyRefreshToken(rawToken);
  } catch {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Invalid or expired refresh token.");
  }

  const stored = findRefreshToken(payload.jti, payload.sub);
  if (
    !stored ||
    stored.revokedAt ||
    new Date(stored.expiresAt).getTime() <= Date.now() ||
    stored.tokenHash !== hashToken(rawToken)
  ) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Refresh token is revoked or invalid.");
  }

  const user = findUserById(payload.sub);
  if (!user) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "User account no longer exists.");
  }

  revokeRefreshToken(payload.jti, payload.sub);
  return issueTokenPair(user);
}

export async function logoutRefreshToken(rawToken: string, userId: string): Promise<void> {
  try {
    const payload = verifyRefreshToken(rawToken);
    if (payload.sub !== userId) return;
    revokeRefreshToken(payload.jti, userId);
  } catch {
    // Treat already-invalid tokens as idempotent logout
  }
}

export async function logoutAllSessions(userId: string): Promise<number> {
  return revokeAllUserRefreshTokens(userId);
}

export async function getUserProfile(userId: string): Promise<UserPublicProfile> {
  const user = findUserById(userId);
  if (!user) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found.");
  }
  return toPublicProfile(user);
}

export async function updateUserProfile(
  userId: string,
  updates: {
    name?: string;
    email?: string;
    allergies?: string[];
    dietaryPreferences?: string[];
    budgetCapAmount?: number | null;
    budgetCurrency?: string | null;
    blockUnknownAllergens?: boolean;
  }
): Promise<UserPublicProfile> {
  if (updates.email !== undefined) {
    const normalizedEmail = updates.email.trim().toLowerCase();
    const existing = findUserByEmail(normalizedEmail);
    if (existing && existing.id !== userId) {
      throw new AppError(409, ERROR_CODES.CONFLICT, "An account with this email already exists.");
    }
    updates = { ...updates, email: normalizedEmail };
  }

  const updated = updateUserSafetyProfile(userId, updates);
  if (!updated) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found.");
  }
  return toPublicProfile(updated);
}

export async function updateUserPreferences(
  userId: string,
  updates: {
    name?: string;
    allergies?: string[];
    dietaryPreferences?: string[];
    budgetCapAmount?: number | null;
    budgetCurrency?: string | null;
    blockUnknownAllergens?: boolean;
  }
): Promise<UserPublicProfile> {
  return updateUserProfile(userId, updates);
}

export async function changeUserPassword(
  userId: string,
  input: { currentPassword: string; newPassword: string }
) {
  const user = findUserById(userId);
  if (!user) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found.");
  }

  const valid = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!valid) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Current password is incorrect.");
  }

  const nextHash = await bcrypt.hash(input.newPassword, env.BCRYPT_SALT_ROUNDS);
  updateUserPasswordHash(userId, nextHash);
  // Revoke all previously issued refresh tokens so old sessions cannot continue
  revokeAllUserRefreshTokens(userId);

  const freshUser = findUserById(userId)!;
  return issueTokenPair(freshUser);
}

export async function deleteUserAccount(userId: string, password: string): Promise<void> {
  const user = findUserById(userId);
  if (!user) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "User not found.");
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Password confirmation failed.");
  }

  deleteUserById(userId);
}
