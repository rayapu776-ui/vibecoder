import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { InvalidTokenError } from "./errors";

const issuer = "vibecoder-auth";
const audience = "vibecoder-api";
const accessLifetime = "15m";
export const refreshLifetimeMs = 30 * 24 * 60 * 60 * 1000;

type TokenType = "access" | "refresh";

function secret(name: "AUTH_ACCESS_SECRET" | "AUTH_REFRESH_SECRET" | "OTP_SECRET") {
  const value = process.env[name];
  if (!value || value.length < 32) {
    throw new Error(`${name} must contain at least 32 characters`);
  }
  return new TextEncoder().encode(value);
}

export function assertAuthSecrets() {
  const values = [
    process.env.AUTH_ACCESS_SECRET,
    process.env.AUTH_REFRESH_SECRET,
    process.env.OTP_SECRET,
  ];
  if (values.some((value) => !value || value.length < 32)) {
    throw new Error("Authentication secrets must each contain at least 32 characters");
  }
  if (new Set(values).size !== values.length) {
    throw new Error("Access, refresh, and OTP secrets must be different");
  }
}

export function hashToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function hashOtp(email: string, code: string) {
  return createHmac("sha256", secret("OTP_SECRET"))
    .update(`${email}:${code}`)
    .digest("hex");
}

export function createOpaqueSessionToken() {
  return randomBytes(32).toString("base64url");
}

async function signToken(userId: string, sessionId: string, type: TokenType) {
  const key = secret(type === "access" ? "AUTH_ACCESS_SECRET" : "AUTH_REFRESH_SECRET");
  const lifetime = type === "access" ? accessLifetime : "30d";

  return new SignJWT({ sid: sessionId, tokenType: type })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(lifetime)
    .sign(key);
}

export async function createAccessToken(userId: string, sessionId: string) {
  return signToken(userId, sessionId, "access");
}

export async function createRefreshToken(userId: string, sessionId: string) {
  return signToken(userId, sessionId, "refresh");
}

export async function verifyToken(token: string, type: TokenType) {
  try {
    const key = secret(type === "access" ? "AUTH_ACCESS_SECRET" : "AUTH_REFRESH_SECRET");
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      issuer,
      audience,
    });

    if (
      typeof payload.sub !== "string" ||
      typeof payload.sid !== "string" ||
      payload.tokenType !== type
    ) {
      throw new InvalidTokenError();
    }

    return { userId: payload.sub, sessionId: payload.sid };
  } catch (error) {
    if (error instanceof InvalidTokenError) {
      throw error;
    }
    throw new InvalidTokenError();
  }
}

