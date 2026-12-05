# Night Shift Stretch Planner

A small single-page app that plans a night nurse's shifts (3 nights a week by default) so her days off come in the longest possible blocks. It pulls her existing schedule from NurseGrid emails and plans around it.

## What it does

- **NurseGrid import.** There are three ways to bring in her schedule:
  - **Gmail connector:** Signs in to `caylaholling@gmail.com` with Google (read-only scope). It searches `from:nursegrid.com` for the last 120 days and parses shift emails and any `.ics` attachments. This runs entirely in the browser.
  - **Paste:** Paste the text of any NurseGrid email, such as a shared schedule, a reminder, or a trade notice.
  - **File:** Upload NurseGrid's calendar export (`.ics`) or a saved email (`.eml`/`.txt`).
- **Optimizer.** An exact dynamic program over every way to place N nights per week.
  - It honors a maximum number of nights in a row.
  - Imported shifts and "Requested Off" days are locked in.
  - The morning after a night counts as a sleep day, not a day off, unless you turn that setting on.
  - It can aim for one longest possible break or several long breaks.
- **Output.** A calendar view where you can tap a day to lock or unlock it. You also get the stats, a "Copy request" message to send to the scheduler, and an `.ics` download of the planned nights.

Everything is saved in `localStorage`. There is no backend.

## Run locally

```bash
npm install
npm run dev      # http://localhost:4317
npm test         # optimizer + parser tests
npm run build
```

## Enabling the Gmail connector

NurseGrid has no public API, so the app reads its notification emails instead. To turn this on:

1. In Google Cloud Console, enable the **Gmail API**. Then create an **OAuth client ID** of type *Web application*.
2. Add `http://localhost:4317` (and your deployed URL) under **Authorized JavaScript origins**.
3. On the OAuth consent screen, add the scope `gmail.readonly`. While the app is in *Testing*, add `caylaholling@gmail.com` as a test user.
4. Create `.env.local`:

   ```
   VITE_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   ```

Until a client ID is set, the Gmail button is disabled and the Paste and File imports still work. Forwarding NurseGrid emails to any inbox and pasting them in works too.
