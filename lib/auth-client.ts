export class AuthApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AuthApiError";
  }
}

export type AuthUser = {
  id: string;
  name: string | null;
  email: string;
};

export type AuthSession = {
  id: string;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
};

let accessToken: string | null = null;
let refreshRequest: Promise<AuthUser | null> | null = null;

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  if (token) {
    headers.set("authorization", `Bearer ${token}`);
  }

  const response = await fetch(`/api/auth${path}`, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store",
  });
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new AuthApiError(response.status, result.error ?? "Authentication request failed");
  }
  return result;
}

export async function signIn(email: string, password: string) {
  const result = await request<{ accessToken: string; user: AuthUser }>("/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  accessToken = result.accessToken;
  return result.user;
}

export async function register(name: string, email: string, password: string) {
  return request<{ message: string }>("/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });
}

export async function resendVerification(email: string) {
  return request<{ message: string }>("/resend-verification", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function verifyEmail(email: string, code: string) {
  const result = await request<{ accessToken: string; user: AuthUser }>("/verify-email", {
    method: "POST",
    body: JSON.stringify({ email, code }),
  });
  accessToken = result.accessToken;
  return result.user;
}

export function restoreSession(): Promise<AuthUser | null> {
  if (!refreshRequest) {
    refreshRequest = request<{ accessToken: string; user: AuthUser }>("/refresh", {
      method: "POST",
    })
      .then((result) => {
        accessToken = result.accessToken;
        return result.user;
      })
      .catch((error: unknown) => {
        accessToken = null;
        if (error instanceof AuthApiError && error.status === 401) {
          return null;
        }
        throw error;
      })
      .finally(() => {
        refreshRequest = null;
      });
  }
  return refreshRequest;
}

export async function authenticatedRequest<T>(path: string, init: RequestInit = {}) {
  if (!accessToken) {
    const user = await restoreSession();
    if (!user || !accessToken) {
      throw new AuthApiError(401, "Your session has expired");
    }
  }

  const failedToken = accessToken;
  try {
    return await request<T>(path, init, failedToken);
  } catch (error) {
    if (!(error instanceof AuthApiError) || error.status !== 401) {
      throw error;
    }
    if (accessToken === failedToken) {
      accessToken = null;
      await restoreSession();
    }
    if (!accessToken) {
      throw error;
    }
    return request<T>(path, init, accessToken);
  }
}

export async function signOut() {
  try {
    await request<{ message: string }>("/logout", { method: "POST" });
  } finally {
    accessToken = null;
  }
}

export async function signOutAll() {
  try {
    await authenticatedRequest<{ message: string }>("/logout-all", { method: "POST" });
  } finally {
    accessToken = null;
  }
}

export function clearAccessToken() {
  accessToken = null;
}
