# Calendar environment variables

Read-only Vercel check on December 29, 2026 (4:49 PM CT), project `portfolio`.
The only project environment variables listed were `VOYAGE_API_KEY` and
`ANTHROPIC_API_KEY`, both for Preview and Production. No calendar variable is
set in either environment, and no branch-specific calendar variable was listed.
No Vercel settings were changed.

## Minimum required

Add `SCENE_CALENDAR_ICAL_URL` as a sensitive/secret environment variable to
**Preview and Production** in the Vercel `portfolio` project. It is the secret
HTTPS iCal address of the dedicated scene calendar
`ari.port.folio.calendar@gmail.com` (Google Calendar: Settings → the calendar →
Integrate calendar → Secret address in iCal format). Do not put this address in
git or in chat. Redeploy both environments afterward so running deployments
receive it. Preview can use the same calendar or a separate test calendar.

The provider is detected automatically from that URL.

## Optional

| Variable                  | Preview | Production | Meaning                                                                                           |
| ------------------------- | ------- | ---------- | ------------------------------------------------------------------------------------------------- |
| `SCENE_CALENDAR_PROVIDER` | missing | missing    | Optional explicit choice: `ical`, `google`, `mock`, or `none`. Use `ical` for the primary option. |
| `SCENE_CALENDAR_ICAL_URL` | missing | missing    | Primary secret HTTPS iCal address. Required unless using the Google alternative.                  |
| `GOOGLE_SA_EMAIL`         | missing | missing    | Alternative: Google service account email.                                                        |
| `GOOGLE_SA_PRIVATE_KEY`   | missing | missing    | Alternative: service account PEM private key; escaped \n is accepted.                             |
| `SCENE_CALENDAR_ID`       | missing | missing    | Alternative: calendar ID; the calendar must be shared with the service account.                   |
| `SCENE_TIME_ZONE`         | missing | missing    | Optional home time zone. Default: `America/Chicago`.                                              |
| `SCENE_TRAVEL_TIME_ZONE`  | missing | missing    | Optional. Default: `event`; or an IANA time zone.                                                 |

Without a calendar configuration, the site falls back to no calendar and still
loads. Local end-to-end tests force `SCENE_CALENDAR_PROVIDER=none`.
