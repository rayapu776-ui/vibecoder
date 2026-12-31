# Vibecoder

Vibecoder uses a Next.js web app and a separate Express 5 authentication API backed by MongoDB and Prisma.

## Local setup

```bash
npm install
```

Copy `.env.example` to `.env`, then configure the MongoDB URL, three independent secrets (each at least 32 characters), and Gmail OAuth2 credentials. The Gmail refresh token must have the `https://mail.google.com/` scope for SMTP delivery.

Create the MongoDB collections and indexes:

```bash
npm run db:push
```

Run both the Next.js UI and Express API together:

```bash
npm run dev
```

The web app is available at `http://localhost:3000`; `/api/auth/*` is proxied to the Express API on port 4000. The API can be started separately with `npm run dev:auth`. In production, run `npm run build`, then `npm start`; both web and API processes are started together.

## Authentication

- Create an account at `/register`, enter the six-digit email code at `/verify-email`, and sign in at `/login`.
- Access tokens are short-lived JWTs returned to the browser and held in memory. Refresh JWTs and opaque session tokens are HttpOnly, SameSite cookies; refresh tokens rotate on every refresh.
- Active device sessions are stored in MongoDB. `/dashboard` lists sessions and supports signing out one device, the current device, or all devices.
- Configure `AUTH_API_URL` if the API is hosted somewhere other than `http://localhost:4000`. In production, keep the API behind a same-origin HTTPS reverse proxy so browser cookies remain first-party.
- Rate limits use the process-local memory store by default. Use a shared rate-limit store when running multiple API instances.

## API routes

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an unverified account and send an email OTP |
| `POST` | `/api/auth/verify-email` | Verify the OTP and create a session |
| `POST` | `/api/auth/resend-verification` | Send a new OTP for a pending account |
| `POST` | `/api/auth/login` | Verify credentials and create a session |
| `POST` | `/api/auth/refresh` | Rotate refresh JWT and issue an access JWT |
| `POST` | `/api/auth/logout` | Revoke the current cookie-backed session |
| `POST` | `/api/auth/logout-all` | Revoke all user sessions |
| `GET` | `/api/auth/me` | Get the authenticated user |
| `GET` | `/api/auth/sessions` | List active sessions |
| `DELETE` | `/api/auth/sessions/:sessionId` | Revoke one session |
