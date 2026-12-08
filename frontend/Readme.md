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
Text turns use Gemini on the backend and voice sessions use an authenticated
Socket.IO relay to Gemini Live, with browser speech recognition and synthesis
as a fallback. Set `GEMINI_API_KEY` in `Backend/.env`; the key is never sent to
the browser. Mock Interview mode remains a separate workspace at `/student/setup`.

## Local API and session behavior

The frontend expects the backend to expose the `/api/auth/*` endpoints and
`/api/health` on port 5000. Authenticated requests use the token in
`localStorage`; student and admin pages are protected by their respective roles.
The navigation status checks browser connectivity, the backend health endpoint,
and the interview socket connection.
