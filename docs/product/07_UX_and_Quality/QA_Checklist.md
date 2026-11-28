# QA Checklist

**Owner:** QA lead (proposed) · **Audience:** QA, engineering, release manager · **Status:** Release checklist · **Version:** 1.0 / 2026-11-24

- [ ] Record release commit, build command/result and lint warnings.
- [ ] Confirm supported Node/runtime and lockfile install from clean environment.
- [ ] Run backend, migration, isolated DB and browser E2E suites; retain results and no production DB access.
- [ ] Check account role changes, token revocation, ownership boundaries and admin path.
- [ ] Check catalog search, stale listing, location coverage and server-calculated totals.
- [ ] Check checkout double submit, network retry, last-stock race, cancel/refund and vendor status.
- [ ] Verify provider sandbox and no live payment state without signed confirmation.
- [ ] Verify service booking slot collision, vendor/customer cancellation and service review/report.
- [ ] Verify upload limits/content, private image expiry/access and S3 failure behavior.
- [ ] Check My Garden persistence claim, account identity and data isolation; block care launch if state is local-only.
- [ ] Check keyboard, screen reader labels, contrast, zoom/reflow and mobile layouts on key journeys.
- [ ] Check database backup, restore, migration plan, health alerts, safe logs and support/rollback plan.
- [ ] Triage all open P0/P1 defects; obtain product, QA and operations sign-off.

This checklist is not marked complete by default. Record evidence and responsible person for every checked item.
