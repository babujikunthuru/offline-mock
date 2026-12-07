# Offline Ai frontend

React and Vite frontend for Offline Ai. Requests to `/api` and `/socket.io` are
proxied to the local backend at `http://localhost:5000`.

## Run locally

1. Install Node.js (20.19+ or 22.12+).
2. Start the backend in another terminal. In `Backend`, configure `.env` from
   `.env.example`, ensure MongoDB is running, then run:

   ```sh
   npm install
   npm run dev
   ```

   The API must be reachable on port 5000; otherwise sign-in and registration
   report an API connection error (502).
3. From this directory, install frontend dependencies:

   ```sh
   npm install
   ```

4. Optionally copy `.env.example` to `.env` and set `VITE_API_URL`. Leave it
   empty to use the local proxy.
5. Start the development server:

   ```sh
   npm run dev
   ```

Open `http://localhost:5173`. To create a production build, run `npm run build`.
The app shell and styles are served locally; no CDN fonts, scripts, or icons are
used.

The student workspace includes a persistent AI Assistant at `/student/assistant`.
It streams responses from the local AI bridge and requires the backend, MongoDB,
and an installed local LLM in the AI service (`AI_TIER=standard` or `high`).
Without those model files, it reports the service as unavailable; it does not
substitute demo answers. Voice input/output use browser Speech Recognition and
Speech Synthesis when supported and provide a text fallback.

## Local API and session behavior

The frontend expects the backend to expose the `/api/auth/*` endpoints and
`/api/health` on port 5000. Authenticated requests use the token in
`localStorage`; student and admin pages are protected by their respective roles.
The navigation status checks browser connectivity, the backend health endpoint,
and the interview socket connection.
