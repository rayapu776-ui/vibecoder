import { randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { Router, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { Prisma } from "@prisma/client";
import { db } from "../lib/db";
import { ApiError, InvalidTokenError } from "./errors";
import {
  createAccessToken,
  createOpaqueSessionToken,
  createRefreshToken,
  hashOtp,
  hashToken,
  refreshLifetimeMs,
  verifyToken,
} from "./auth-tokens";
import { sendVerificationCode } from "./email";

const sessionCookie = "session_token";
const refreshCookie = "refresh_token";
const otpLifetimeMs = 10 * 60 * 1000;
const maxOtpAttempts = 5;
const passwordMaxBytes = 72;

type AuthUser = {
  id: string;
  name: string | null;
  email: string;
};

function bodyRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(400, "A JSON object is required");
  }
  return value as Record<string, unknown>;
}

function requiredText(body: Record<string, unknown>, field: string) {
  const value = body[field];
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, `${field} is required`);
  }
  return value.trim();
}

function normalizedEmail(value: string) {
  const email = value.toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, "Enter a valid email address");
  }
  return email;
}

function passwordValue(value: string) {
  if (value.length < 12 || Buffer.byteLength(value, "utf8") > passwordMaxBytes) {
    throw new ApiError(400, "Password must be at least 12 characters and no more than 72 bytes");
  }
  return value;
}

function requiredPassword(body: Record<string, unknown>) {
  const value = body.password;
  if (typeof value !== "string" || !value) {
    throw new ApiError(400, "password is required");
  }
  return value;
}

function userDto(user: AuthUser) {
  return { id: user.id, name: user.name, email: user.email };
}

function cookieOptions(maxAge?: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/api/auth",
    ...(maxAge === undefined ? {} : { maxAge }),
  };
}

function setSessionCookies(res: Response, sessionToken: string, refreshToken: string) {
  res.cookie(sessionCookie, sessionToken, cookieOptions(refreshLifetimeMs));
  res.cookie(refreshCookie, refreshToken, cookieOptions(refreshLifetimeMs));
}

function clearSessionCookies(res: Response) {
  const options = cookieOptions();
  res.clearCookie(sessionCookie, options);
  res.clearCookie(refreshCookie, options);
}

function cookieValue(req: Request, name: string) {
  const value: unknown = req.cookies?.[name];
  return typeof value === "string" ? value : null;
}

function otpEquals(left: string, right: string) {
  const leftBytes = Buffer.from(left, "hex");
  const rightBytes = Buffer.from(right, "hex");
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

async function sendOtp(email: string) {
  const existing = await db.emailVerificationOtp.findUnique({ where: { email } });
  if (existing && existing.lastSentAt.getTime() > Date.now() - 60_000) {
    throw new ApiError(429, "Wait a minute before requesting another verification code");
  }

  const code = randomInt(100_000, 1_000_000).toString();
  const codeHash = hashOtp(email, code);
  await db.emailVerificationOtp.upsert({
    where: { email },
    create: { email, codeHash, expiresAt: new Date(Date.now() + otpLifetimeMs) },
    update: {
      codeHash,
      attempts: 0,
      expiresAt: new Date(Date.now() + otpLifetimeMs),
      lastSentAt: new Date(),
    },
  });

  try {
    await sendVerificationCode(email, code);
  } catch (error) {
    console.error("Failed to send email verification code", error);
    await db.emailVerificationOtp.deleteMany({ where: { email, codeHash } });
    throw new ApiError(503, "Unable to send a verification email right now");
  }
}

function currentAuth(req: Request) {
  if (!req.auth) {
    throw new ApiError(401, "Authentication is required");
  }
  return req.auth;
}

function apiRateLimit(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: "Too many requests. Please try again later." }),
  });
}

async function startSession(user: AuthUser, req: Request, res: Response) {
  const sessionToken = createOpaqueSessionToken();
  const sessionId = randomUUID();
  const expiresAt = new Date(Date.now() + refreshLifetimeMs);
  const [accessToken, refreshToken] = await Promise.all([
    createAccessToken(user.id, sessionId),
    createRefreshToken(user.id, sessionId),
  ]);
  await db.authSession.create({
    data: {
      id: sessionId,
      userId: user.id,
      sessionTokenHash: hashToken(sessionToken),
      refreshTokenHash: hashToken(refreshToken),
      userAgent: req.get("user-agent")?.slice(0, 512),
      expiresAt,
    },
  });

  setSessionCookies(res, sessionToken, refreshToken);
  return { accessToken, user: userDto(user) };
}

const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  const header = req.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) {
    res.status(401).json({ error: "Authentication is required" });
    return;
  }

  try {
    const claims = await verifyToken(token, "access");
    const session = await db.authSession.findFirst({
      where: {
        id: claims.sessionId,
        userId: claims.userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (!session) {
      res.status(401).json({ error: "Session is no longer active" });
      return;
    }

    req.auth = { userId: claims.userId, sessionId: claims.sessionId };
    void db.authSession.update({
      where: { id: session.id },
      data: { lastUsedAt: new Date() },
    }).catch((error: unknown) => {
      console.error("Failed to update session activity", error);
    });
    next();
  } catch (error) {
    if (error instanceof InvalidTokenError) {
      res.status(401).json({ error: "Invalid or expired access token" });
      return;
    }
    next(error);
  }
};

export const authRouter = Router();

authRouter.post(
  "/register",
  apiRateLimit(15 * 60 * 1000, 5),
  async (req, res) => {
    const body = bodyRecord(req.body);
    const name = requiredText(body, "name");
    const email = normalizedEmail(requiredText(body, "email"));
    const password = passwordValue(requiredPassword(body));

    const existing = await db.user.findUnique({ where: { email } });
    if (existing?.emailVerified) {
      throw new ApiError(409, "An account with this email already exists");
    }
    if (existing) {
      throw new ApiError(409, "An account is awaiting verification. Request a new code instead.");
    }

    const passwordHash = await bcrypt.hash(password, 12);
    try {
      await db.user.create({ data: { name, email, passwordHash } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ApiError(409, "An account with this email already exists");
      }
      throw error;
    }

    await sendOtp(email);
    res.status(201).json({ message: "Verification code sent. It expires in 10 minutes." });
  },
);

authRouter.post(
  "/resend-verification",
  apiRateLimit(15 * 60 * 1000, 5),
  async (req, res) => {
    const body = bodyRecord(req.body);
    const email = normalizedEmail(requiredText(body, "email"));
    const user = await db.user.findUnique({ where: { email } });
    if (user && !user.emailVerified && user.passwordHash) {
      await sendOtp(email);
    }
    res.json({ message: "If the account is awaiting verification, a new code has been sent." });
  },
);

authRouter.post(
  "/verify-email",
  apiRateLimit(15 * 60 * 1000, 10),
  async (req, res) => {
    const body = bodyRecord(req.body);
    const email = normalizedEmail(requiredText(body, "email"));
    const code = requiredText(body, "code");
    if (!/^\d{6}$/.test(code)) {
      throw new ApiError(400, "Verification code must contain 6 digits");
    }

    const otp = await db.emailVerificationOtp.findUnique({ where: { email } });
    if (!otp || otp.expiresAt <= new Date()) {
      if (otp) await db.emailVerificationOtp.deleteMany({ where: { id: otp.id } });
      throw new ApiError(400, "Invalid or expired verification code");
    }

    if (!otpEquals(otp.codeHash, hashOtp(email, code))) {
      if (otp.attempts + 1 >= maxOtpAttempts) {
        await db.emailVerificationOtp.deleteMany({ where: { id: otp.id } });
      } else {
        await db.emailVerificationOtp.updateMany({
          where: { id: otp.id },
          data: { attempts: { increment: 1 } },
        });
      }
      throw new ApiError(400, "Invalid or expired verification code");
    }

    const consumed = await db.emailVerificationOtp.deleteMany({
      where: { id: otp.id, codeHash: otp.codeHash },
    });
    if (consumed.count !== 1) {
      throw new ApiError(400, "Invalid or expired verification code");
    }
    const user = await db.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) {
      throw new ApiError(400, "Verification request is no longer valid");
    }
    const verifiedUser = await db.user.update({
      where: { id: user.id },
      data: { emailVerified: new Date() },
    });
    const tokens = await startSession(verifiedUser, req, res);
    res.json(tokens);
  },
);

authRouter.post(
  "/login",
  apiRateLimit(15 * 60 * 1000, 10),
  async (req, res) => {
    const body = bodyRecord(req.body);
    const email = normalizedEmail(requiredText(body, "email"));
    const password = requiredPassword(body);
    if (Buffer.byteLength(password, "utf8") > passwordMaxBytes) {
      throw new ApiError(401, "Email or password is incorrect");
    }
    const user = await db.user.findUnique({ where: { email } });

    if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new ApiError(401, "Email or password is incorrect");
    }
    if (!user.emailVerified) {
      throw new ApiError(403, "Verify your email address before signing in");
    }

    const tokens = await startSession(user, req, res);
    res.json(tokens);
  },
);

authRouter.post(
  "/refresh",
  apiRateLimit(15 * 60 * 1000, 60),
  async (req, res) => {
    const sessionToken = cookieValue(req, sessionCookie);
    const refreshToken = cookieValue(req, refreshCookie);
    if (!sessionToken || !refreshToken) {
      clearSessionCookies(res);
      throw new ApiError(401, "Session has expired");
    }

    let claims: Awaited<ReturnType<typeof verifyToken>>;
    try {
      claims = await verifyToken(refreshToken, "refresh");
    } catch (error) {
      clearSessionCookies(res);
      if (error instanceof InvalidTokenError) {
        throw new ApiError(401, "Session has expired");
      }
      throw error;
    }

    const session = await db.authSession.findFirst({
      where: {
        id: claims.sessionId,
        userId: claims.userId,
        sessionTokenHash: hashToken(sessionToken),
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { user: true },
    });
    if (!session) {
      clearSessionCookies(res);
      throw new ApiError(401, "Session has expired");
    }

    if (session.refreshTokenHash !== hashToken(refreshToken)) {
      await db.authSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      clearSessionCookies(res);
      throw new ApiError(401, "Refresh token reuse detected; this session was revoked");
    }

    const [accessToken, nextRefreshToken] = await Promise.all([
      createAccessToken(session.userId, session.id),
      createRefreshToken(session.userId, session.id),
    ]);
    const rotated = await db.authSession.updateMany({
      where: {
        id: session.id,
        sessionTokenHash: hashToken(sessionToken),
        refreshTokenHash: hashToken(refreshToken),
        revokedAt: null,
      },
      data: {
        refreshTokenHash: hashToken(nextRefreshToken),
        lastUsedAt: new Date(),
      },
    });
    if (rotated.count !== 1) {
      await db.authSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      clearSessionCookies(res);
      throw new ApiError(401, "Refresh token is no longer valid");
    }

    res.cookie(refreshCookie, nextRefreshToken, cookieOptions(refreshLifetimeMs));
    res.json({ accessToken, user: userDto(session.user) });
  },
);

authRouter.post("/logout", async (req, res) => {
  const sessionToken = cookieValue(req, sessionCookie);
  if (sessionToken) {
    await db.authSession.updateMany({
      where: { sessionTokenHash: hashToken(sessionToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  clearSessionCookies(res);
  res.json({ message: "Signed out of this device" });
});

authRouter.post("/logout-all", requireAuth, async (req, res) => {
  const { userId } = currentAuth(req);
  await db.authSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  clearSessionCookies(res);
  res.json({ message: "Signed out of all devices" });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const { userId } = currentAuth(req);
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });
  if (!user) throw new ApiError(401, "Account no longer exists");
  res.json({ user });
});

authRouter.get("/sessions", requireAuth, async (req, res) => {
  const { userId, sessionId } = currentAuth(req);
  const sessions = await db.authSession.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastUsedAt: "desc" },
    select: {
      id: true,
      userAgent: true,
      createdAt: true,
      lastUsedAt: true,
      expiresAt: true,
    },
  });
  res.json({
    currentSessionId: sessionId,
    sessions: sessions.map((session) => ({ ...session, current: session.id === sessionId })),
  });
});

authRouter.delete("/sessions/:sessionId", requireAuth, async (req, res) => {
  const { userId, sessionId: currentSessionId } = currentAuth(req);
  const { sessionId } = req.params;
  if (typeof sessionId !== "string") {
    throw new ApiError(400, "Invalid session identifier");
  }
  const revoked = await db.authSession.updateMany({
    where: { id: sessionId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (revoked.count === 0) {
    throw new ApiError(404, "Active session not found");
  }
  if (sessionId === currentSessionId) {
    clearSessionCookies(res);
  }
  res.json({ message: "Session signed out" });
});
