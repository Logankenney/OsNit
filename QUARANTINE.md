# Quarantine

OsNit is a **quarantined** project of Jarvis, Logan's agent system (Logan, 2026-12-04: "we will quarintine this
project"). Until Logan releases it in writing:

- **One way only.** Jarvis may publish to this repository (the site's source lives in Jarvis as the control copy and
  arrives here as pull requests). Nothing in this repository is read by, or writes to, any other Jarvis system, and
  nothing of Jarvis itself is published here: no Jarvis code, configuration, records or keys.
- **Its own secrets.** Any key OsNit needs is an Actions secret of this repository only, used by the collector in
  GitHub Actions. It is never in the page, the repository, or Jarvis.
- **Its own agents.** In Jarvis, OsNit's team (Researcher department, OsNit sub-department) works only inside OsNit,
  shares with no other department, and has no web, memory or GitHub-write capability of its own.
- **Public data only.** Openly licensed public feeds, used within their terms. No personal data, no accounts, no
  analytics, no cookies.
- **People decide.** Every change is a pull request that Logan merges. The scheduled workflow only refreshes data.

Releasing the quarantine is Logan's decision, recorded in Jarvis (`config/policy.yaml` `osnit.released_by`).
