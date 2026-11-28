# Challenges and Tradeoffs

**Owner:** Product lead (proposed) · **Audience:** Product peers, interviewers, leadership · **Status:** Analysis, not historical retrospective · **Version:** 1.0 / 2026-11-24

| Tradeoff | Tension | Proposed handling |
|---|---|---|
| Feature breadth vs core reliability | Many adjacent surfaces can dilute validation of marketplace loop | Sequence catalog → vendor → order → fulfillment before growth features |
| COD access vs fraud/collection cost | Easier customer entry, harder cash/reconciliation operations | Pilot with explicit controls; measure failed delivery and collection cost |
| Live payment vs readiness | Online methods can increase convenience but add provider/refund obligations | Keep disabled until external acceptance and operating procedures pass |
| Local state vs persistence | Fast UI prototype vs expectation of durable personal data | Label demo behavior or add owner-scoped persistence before marketing |
| Private media vs convenience | Images need fast display while protecting user-uploaded rooms | Stream through API with signed access; verify hosted bucket policy |
| Local discovery vs coverage clarity | Broad browsing vs placing unserviceable orders | Make location and eligibility explicit and measure coverage gaps |

No completed historical tradeoff meeting is documented here. Founder decisions and research may change these recommendations.
