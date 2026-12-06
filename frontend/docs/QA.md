# Offline Ai frontend QA

## Prerequisites

- Start the backend and its database using the backend setup instructions.
- In `frontend/`, run `npm install` and `npm run dev`. Vite dev and preview servers proxy `/api` and `/socket.io` to `http://localhost:5000` by default; set `VITE_API_PROXY_TARGET` if the backend listens elsewhere.
- Use a secure origin (`localhost` is allowed) and grant microphone access for voice checks.
- Run `npm test` and `npm run build` before browser testing.

## Manual end-to-end checklist

Use the latest stable Chrome and Edge. Repeat the voice-specific checks in each browser.

1. [ ] Register with a new student account at `/register`; sign out and sign in at `/login`.
2. [ ] Verify a student cannot access `/admin/dashboard` and an admin cannot access `/student/dashboard`.
3. [ ] Upload a supported `.md`, `.txt`, or `.pdf` notes file. Confirm the upload status and created note set.
4. [ ] Set up a five-question interview in Voice mode. Verify the prompt and question count.
5. [ ] During WARMUP, ASK, REACT, HINT, and FOLLOWUP, confirm the microphone track is disabled and no `audio:chunk` events are sent. Confirm it is enabled only during LISTEN.
6. [ ] Speak one answer, pause for the configured silence interval, and verify exactly one turn-end event. Confirm keyboard/background noise does not repeatedly trigger speech.
7. [ ] Complete all five questions, read the report, and retry one question. Confirm the displayed score delta is returned by the API.
8. [ ] Repeat interview setup and completion in Text mode with microphone permission denied.
9. [ ] Run each of the four drills to completion in voice and typed fallback modes. Navigate away mid-drill and confirm its timer and microphone stop.
10. [ ] In a second browser, open the admin live monitor. Start a student interview and verify its row appears and updates; complete it and verify removal after 30 seconds. Confirm stale rows are marked after 60 seconds.
11. [ ] Change the rubric weights, save, refresh, and verify the same values. Export CSV and open it in a spreadsheet application.
12. [ ] In student settings, confirm recordings are off by default. Enable them for an answer, verify playback and local delete, then purge all personal data and verify the confirmation while remaining signed in.
13. [ ] Disconnect the backend and verify an available dashboard/report offline copy is labeled. Restore it and verify live data recovers.
14. [ ] Use keyboard-only navigation, verify visible focus and route-change focus, inspect state/error announcements with a screen reader, verify WCAG AA color contrast, and enable reduced motion.
15. [ ] At 360 px viewport width, check the interview controls, transcript, report, and admin tables for horizontal overflow.
16. [ ] Inspect the Network panel on each flow. Confirm UI assets are local and requests go only to this origin's `/api` or `/socket.io` routes; no third-party requests occur.
17. [ ] Start the production preview with the backend available. Reload `/student/setup` and `/student/report/:id` directly and confirm the SPA routes and same-origin API proxy work.

## Current implementation coverage

The source includes login/register, dashboard, notes library, interview setup, live interview, report, drills, settings, and admin dashboard/content/rubric pages. The unit suite covers auth/API behavior, role protection, voice-command and filler matching, state announcements, notes workflows, interview setup/mic-check transitions, and the audio visualizer. The full backend-driven interview, microphone permissions and physical devices, second-browser live feed, full-page WCAG contrast audit, and latest-stable Chrome/Edge checks remain manual deployment checks; do not mark their checklist items complete based only on the unit suite.

### Contrast spot-check

These normal-text pairs were calculated against the WCAG AA 4.5:1 threshold: slate-500 on white (4.76:1), slate-500 on slate-50 (4.55:1), teal-700 on white (5.47:1), and slate-300 on slate-900 (12.02:1). State and error banner text/background pairs also exceed 9:1. This is a palette spot-check, not a full-page browser audit; complete checklist item 14 in the target browsers.

## Production build and serving

`npm run build` creates the Vite production output in `dist/`; `npm run preview` serves it locally. The API and Socket.IO endpoints must be same-origin in production or reverse-proxied by the host. One Express option is to serve `frontend/dist` with `express.static` and send `index.html` for the SPA routes after API routes are registered:

```js
app.use(express.static(path.resolve('frontend/dist')))
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next()
  res.sendFile(path.resolve('frontend/dist/index.html'))
})
```

Keep `/api` and `/socket.io` proxy routes ahead of the SPA fallback. The build should be deployed together with the backend; the frontend does not call third-party services.
