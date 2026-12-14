# AI Interview Portal

A React + Express + MongoDB application for role-based mock interviews and AI-assisted answer feedback.

## Requirements

- Node.js 18 or newer
- MongoDB local instance or MongoDB Atlas
- Gemini API key (optional; the evaluator uses a clearly labelled heuristic fallback when it is not configured)

## Setup

### 1. Configure the backend

```bash
cd server
npm install
```

Copy `.env.example` to `.env` and set:

- `MONGO_URI`: MongoDB connection string.
- `JWT_SECRET`: a private random secret of at least 32 characters. Do not commit `.env`.
- `CLIENT_ORIGIN`: comma-separated allowed frontend origins.
- `GEMINI_API_KEY`: optional Gemini API key.
- `GEMINI_MODEL`: model name supported by your Google AI project.

Start the backend:

```bash
npm run dev
```

The API listens on port 5000 by default. Check `http://localhost:5000/api/health` for service and database status.

### 2. Configure the frontend

In another terminal:

```bash
cd client
npm install
```

Copy `.env.example` to `.env`. Set `VITE_API_BASE_URL` if the API is not running at `http://localhost:5000/api`.

Start the frontend:

```bash
npm run dev
```

## Tests and build

Backend unit tests:

```bash
cd server
npm test
```

Frontend production build:

```bash
cd client
npm run build
```

## Security and data correctness

- All interview, history, report, and account-settings APIs require a verified bearer token.
- Session reads and answer writes are scoped to the authenticated account.
- Account deletion uses the authenticated user ID only; a client-supplied email cannot select another account.
- Mock social-login identities and mock JWT tokens are disabled. Social sign-in must not be enabled until a real provider ID-token verification flow is implemented.
- The API fails closed if `JWT_SECRET` is missing or too short. Never use a hard-coded production secret.
- Request bodies and user-provided text have size limits and are validated on the server.
- Browser-side state is not treated as the source of truth for interview scores or reports.
- The current bearer-token implementation stores the token in browser localStorage. This is vulnerable if an XSS flaw exists; a production deployment should migrate to Secure, HttpOnly, SameSite cookies with CSRF protection.
- The built-in authentication limiter is process-local. Deployments with multiple server instances should use a shared rate-limit store (for example Redis) and add monitoring.

## API overview

| Method | Endpoint | Authentication |
|---|---|---|
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| GET | `/api/auth/me` | Required |
| GET | `/api/interviews` | Required |
| POST | `/api/sessions` | Required |
| GET | `/api/session/:id` | Required; owner only |
| POST | `/api/answers` | Required; owner only |
| POST | `/api/finish` | Required; owner only |
| GET | `/api/history` | Required; current user only |
| GET/PATCH | `/api/users/me/settings` | Required |
| PUT | `/api/users/me/password` | Required |
| DELETE | `/api/users/me` | Required |

Unknown session IDs return 404. The API does not fabricate replacement sessions or silently downgrade authenticated requests to guest mode.
