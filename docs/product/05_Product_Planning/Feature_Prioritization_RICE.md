# Feature Prioritization (RICE)

**Owner:** Product lead (proposed) · **Audience:** Founder, product, engineering · **Status:** Directional scoring only; reach/impact unmeasured · **Version:** 1.0 / 2026-11-24

RICE = Reach × Impact × Confidence ÷ Effort. Because NIVA has no validated reach or conversion baseline in this repository, numeric values below are deliberately not fabricated. Use ordinal bands for sequencing, then replace with cohort data.

| Initiative | Reach hypothesis | Impact | Confidence | Effort | Direction |
|---|---|---|---|---|---|
| Reliable order/vendor loop (F-MKT/ORD/VND) | High within pilot | Very high | Medium: code exists, field workflow untested | Medium | First |
| Recovery, backups, deployment safety (F-OPS) | All users/operations | Very high | High that controls are launch requirements | Medium | First / gate |
| Payment provider live acceptance (F-FIN) | Paid cohort | Very high | High business dependency; provider outcome unknown | Large | Before paid launch |
| My Garden persistence (F-GDN) | Garden-engaged segment | Medium | Low until discovery | Large | Validate after commerce core |
| Community/lend expansion (F-COM/LEND) | Local members | Medium | Low; safety and demand unvalidated | Medium/Large | Later |
| AI generation expansion (F-AI) | Interested users | Low/medium | Low; cost/provider output unverified | Medium | Gate/optional |

Re-score using actual eligible users (reach), observed outcome impact, research confidence, and engineering/operations effort. Review dependencies and risk alongside the score; RICE is not an override for safety gates.
