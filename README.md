# Pokie Tracker

Baby tracking app (feeds, diapers, pumping, weight, milestones, vaccines) for parents and caretakers. Live at https://pokie-tracker.web.app

- `public/` — the app (what Firebase Hosting serves)
- `firestore.rules` — database security rules
- `functions/` — nightly job that wipes households after the 7-day deletion grace period; `forwardInboundEmail`, which forwards mail sent to hello@pokietracker.in (via Resend) to pokietracker.in@gmail.com
- `.github/workflows/deploy.yml` — every push to `main` deploys the site and rules (keyless sign-in to Google Cloud). `.github/workflows/deploy-functions.yml` — deploys `functions/` when it changes (needs GitHub secrets RESEND_API_KEY and RESEND_WEBHOOK_SECRET)

Deploy by hand from a computer: `firebase deploy`
