# Security

- **No secrets in the repository or the page.** Keys are GitHub Actions secrets of this repository, read only by the
  collector at build time and sent only in request headers. `checks.yml` fails a pull request that looks like it
  commits a key. If you think a key was exposed, rotate it at its issuer and replace the secret.
- **No visitor data.** The site has no accounts, analytics, cookies or third-party scripts; every script is served from
  this repository. Your location is used only when you press "What is over me?" and never leaves your browser.
  Your view settings are kept in your browser's local storage under `osnit.*`.
- **Untrusted text.** Headlines, names and titles from feeds are escaped before they are shown; links are only
  `https:`.
- **Least privilege.** Workflows have read-only contents permission; only the Pages deploy can write, to Pages.

Report a problem through the repository's Security tab (private vulnerability reporting) or an issue without details.
