g# PulseWorks AI

A responsive workspace dashboard built with React and Vite. It includes a live connection-status banner, task overview and filters, and a task form with strict client-side Zod validation.

## Backend API

The React/Vite application lives in `Frontend/` and uses React Router for navigation. The Express API lives in `Backend/` and uses MongoDB through Mongoose. Backend code is organized into `config/`, `controllers/`, `middleware/`, `models/`, `routes/`, and `services/`. Set `MONGODB_URI` in `Backend/.env` to your MongoDB connection string. Configure `CORS_ORIGINS` there as a comma-separated list of trusted frontend origins.

- `npm run server` — start the API.
- `npm run server:dev` — start the API with Node watch mode.
- `GET /api/health` — check API and database status.
- `/api/tasks` and `/api/users` — CRUD endpoints (GET collection/item, POST, PATCH item, DELETE item).
- `/api/activity` and `/api/chat` — authenticated task activity and persistent one-to-one messages, with Socket.IO live updates.
- `/api/ai` — authenticated, rate-limited task summaries and workspace insights using a server-side Groq proxy.

### Authentication and roles

The API uses seven-day JWT sessions in an `HttpOnly` cookie. New passwords are stored as bcrypt hashes; existing scrypt hashes are upgraded after a successful login. New registrations are Members by default; only addresses listed in the server-side `ADMIN_EMAILS` allowlist receive Admin access during registration. Administrators can promote or demote users from the Team access page. Members can only read and modify tasks they created, while Admins can manage all tasks and users. User administration is protected on the API as well as hidden from Members in the UI.

Copy `Backend/.env.example` to `Backend/.env`, set `MONGODB_URI`, and replace `AUTH_JWT_SECRET` with at least 32 random bytes. Set `ADMIN_EMAILS` to one or more comma-separated administrator email addresses before creating those accounts. `CORS_ORIGINS` must contain the exact frontend origins; credentialed API requests are limited to those origins. For cross-site deployments set `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` and serve the API over HTTPS. Never expose these settings through frontend `VITE_` variables or commit real secrets.

- `POST /api/auth/register` — create a Member account (or an allowlisted Admin account).
- `POST /api/auth/login` — create an HttpOnly session cookie.
- `POST /api/auth/logout` — clear the session cookie.
- `GET /api/auth/me` — return the current account and role.
- `/api/tasks` — authenticated task API; Members see only their own tasks.
- `/api/users` — Admin-only user and role management.
- `/api/activity` — authenticated recent activity; Members see events for their own tasks and Admins see all events.
- `/api/chat/users` and `/api/chat/:userId/messages` — authenticated contact and conversation history.
- Socket.IO — authenticated by the existing HttpOnly session cookie; `chat:send` persists a direct message and delivers `chat:message` to both participants.
- `POST /api/ai/tasks/:id/summarize` — generate and save an AI task summary.
- `POST /api/ai/insights` — generate AI insights from the current user's accessible tasks. AI routes are limited to 10 requests per minute per IP.

Set `GROQ_API_KEY` in `Backend/.env` to enable AI summaries and insights. The key must not use a `VITE_` prefix or be placed in frontend configuration. The backend proxy applies a 20-second provider timeout and only accepts the configured AI model choices.

Existing user records without a password can be activated by registering with the same email address. Existing tasks without an owner remain visible to Admins but are not accessible to Members.

### Production deployment (Vercel, Render, MongoDB Atlas)

The repository includes a Vercel configuration (`vercel.json`) and a Render Blueprint (`render.yaml`). Both hosting providers serve the application over HTTPS; the frontend also sends HSTS, and the API requires HTTPS-only CORS origins in production. Cross-site authentication cookies are configured as `SameSite=None; Secure`.

1. **Rotate local credentials before deploying.** Do not commit `Backend/.env` or `Frontend/.env.local`. If credentials in a local environment file have been exposed, rotate them before using them in production.
2. **Create the Atlas database.** Create a database user with a strong unique password and a database, then copy its `mongodb+srv://` connection string. Replace any URI-reserved characters in the password with percent-encoding. In Atlas Network Access, allow Render's outbound IP addresses if your Render plan provides stable addresses; otherwise, Atlas may require a broader IP allowlist. Prefer the narrowest allowlist your plan supports. Never put this URI in frontend configuration.
3. **Create the Render API.** Connect the Git repository and deploy its Blueprint from `render.yaml`. Set `MONGODB_URI` to the Atlas URI, `CORS_ORIGINS` to the exact HTTPS Vercel origin(s), and `ADMIN_EMAILS` to the administrator email address(es). Render generates `AUTH_JWT_SECRET` for this service. Wait for `GET /api/health` to report `{"status":"ok","database":"connected"}` and copy the Render HTTPS service URL.
4. **Create the Vercel frontend.** Import the same repository with the project root at the repository root; `vercel.json` configures the Vite build and output. Set the Vercel environment variable `VITE_API_BASE_URL` to the Render service URL (for example, `https://pulseworks-api.onrender.com`) with no trailing slash, then deploy. Add any custom domain in Vercel and wait for its TLS certificate.
5. **Lock CORS to the deployed site.** Update Render's `CORS_ORIGINS` to the exact Vercel production origin (for example, `https://your-project.vercel.app`), plus the custom domain origin if used, comma-separated with no paths or trailing slashes. Do not allow HTTP or wildcard origins. Redeploy/restart the API after changing environment variables. Preview deployments are intentionally not allowed unless their exact HTTPS origins are added.
6. **Verify the live deployment.** Open the Vercel HTTPS URL, register an allowlisted Admin account, sign in, and verify authenticated API requests, task CRUD, and chat. Check that the Render health endpoint is healthy and that browser requests from the Vercel origin succeed; requests from an unlisted origin should fail CORS.

The Render free plan may sleep when idle, so the first request after inactivity can be delayed. Optional AI and image-upload features need `GROQ_API_KEY` and Cloudinary credentials configured as Render environment variables; never expose them as `VITE_` variables. For local setup, copy `Backend/.env.example` to `Backend/.env` and replace its placeholders.

### Task image attachments

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `Backend/.env`. Keep these values server-side; never prefix them with `VITE_` or commit them. Task creation accepts up to 5 image attachments, each no larger than 5 MB. Images are uploaded to Cloudinary over HTTPS, and their secure URLs are saved in the task's `attachments` array in MongoDB. Creating tasks without attachments does not require Cloudinary credentials.

## Getting started

1. Install dependencies from the repository root with `npm install`.
2. Set any frontend values in `Frontend/.env.local` (for example, `VITE_API_BASE_URL`).
3. Set backend values in `Backend/.env`.
4. Start the frontend with `npm run start`.

## Available scripts

- `npm run start` — start the Vite development server.
- `npm run build` — create a production build.
- `npm run lint` — run ESLint.
- `npm test` — run authentication/AI service tests and Jest/Supertest API route tests.
- `npm run test:services` — run the existing Node.js service tests.
- `npm run test:routes` — run the Jest/Supertest authentication and CRUD route tests. These tests use in-memory model doubles, so MongoDB and Cloudinary are not required.
- `npm run preview` — preview the production build.
