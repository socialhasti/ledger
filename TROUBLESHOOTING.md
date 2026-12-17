# Troubleshooting
Cloud save fails: keep local outbox, show error, retry with backoff. 401: reauthenticate without dropping pending data. 403: check membership and role. 409: preserve both revisions and offer review/export; never force overwrite silently. 429/quota: keep local changes and retry later. Storage failure: show visible warning and offer export. Bad backup: reject without mutation. New origin has no old browser storage: import private JSON manually. Offline assets unavailable: verify service worker installation and cached dependencies.

Approved scope: 17 December 2026. Original W4 HTML is the source of truth. Do not replace its UI, workflows, calculations or features. Public repository contains code and synthetic fixtures only. No live deployment until acceptance tests pass.
