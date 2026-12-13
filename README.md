# Pokie Tracker

Baby tracking app (feeds, diapers, pumping, weight, milestones, vaccines) for parents and caretakers. Live at https://pokie-tracker.web.app

- `public/` — the app (what Firebase Hosting serves)
- `firestore.rules` — database security rules
- `functions/` — nightly job that wipes households after the 7-day deletion grace period
- `.github/workflows/deploy.yml` — every push to `main` deploys the site and rules (keyless sign-in to Google Cloud). Deploy `functions/` from a computer: `firebase deploy --only functions`

Deploy by hand from a computer: `firebase deploy`
