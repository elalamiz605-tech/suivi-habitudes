# Security policy

Report a vulnerability through a private GitHub security advisory on this repository, not a public issue. You will get an answer within 7 days.

## How the app protects your data

- No account needed: everything stays in the browser's localStorage. Nothing is sent anywhere without your action.
- With a Momentum Cloud account, data is encrypted on the device before upload (AES-256-GCM). The key never leaves the device; it is wrapped by your password and by your recovery code so a forgotten password does not lose your data.
- The server only gets a small plaintext digest for reminders and the buddy challenge: habit names with reminder times, done/total counters, best streak.
- Local secrets (GitHub gist token, Claude API key) are never synced.
- Content Security Policy: scripts only from this origin; network only to the Momentum Cloud server, GitHub (gist sync) and the Claude API (optional coach).
- Two-factor authentication (TOTP) and per-device sign-out are available in Settings.
- No third-party analytics, no trackers, no cookies.

Server side: see https://github.com/elalamiz605-tech/momentum-cloud/blob/main/SECURITY.md
