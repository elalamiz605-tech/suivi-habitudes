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

## How the Momentum Cloud server protects your account

- Passwords: bcrypt (12 rounds). Session tokens: 32 random bytes, stored as SHA-256 hashes, 90-day expiry, revocable per device or all at once.
- Recovery codes: 80 bits of entropy, shown once, stored hashed, single use. A reset with the recovery code opens a session without the second factor: the code acts as a backup code, so keep it as safe as the authenticator.
- Brute force: per-e-mail lockout after 5 failures (1 min doubling up to 24 h), plus IP rate limiting on sign-in routes.
- Input validation on every route, security headers, strict CORS, 2 MB body limit.
- Secrets that belong to the device (gist token, Claude key) are stripped if they ever reach the server.
- E-mail confirmation: single-use link, 32 random bytes stored as a SHA-256 hash, 48-hour expiry, resend limited to one per minute.
- Payments (Stripe): card data never reaches the server. Webhooks are accepted only with a valid Stripe signature, and every event is applied once.
- Backups: daily, AES-256-GCM encrypted with a key derived from a passphrase; a wrong passphrase or any tampering is rejected.
- Error reports: anonymous (no account id, no address), size-limited, rate limited, deleted after 30 days.
- Dependencies audited in CI and kept current automatically.

With end-to-end encryption enabled, habits, tasks, notes and moods are encrypted on the device; the server only receives the small digest described above, which is what push reminders and the buddy challenge need.
