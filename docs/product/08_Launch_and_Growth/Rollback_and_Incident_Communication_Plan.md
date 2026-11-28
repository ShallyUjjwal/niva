# Rollback and Incident Communication Plan

**Owner:** Incident commander (requires founder assignment) · **Audience:** Engineering, operations, support, leadership · **Status:** Proposed playbook · **Version:** 1.0 / 2026-11-24

## Trigger and response

Trigger for suspected account/data exposure, incorrect charge/refund, ledger mismatch, oversell, widespread order failure, private image exposure, or unrecoverable database issue. Name one incident commander, engineering lead, support/comms owner and decision approver. Stop affected flow (for example, live payments or new checkout) before attempting a risky data fix.

## Technical containment

Preserve request IDs and safe logs; do not collect tokens, payment secrets or unnecessary personal data. Roll back application image only if schema remains backward-compatible. Database migrations require forward-fix or reviewed restore plan; never assume rollback SQL is safe. Reconcile provider state before retrying payment/refund operations. Verify health, orders, storage and data isolation after recovery.

## Communication

Communicate verified facts, affected timeframe, customer actions, support channel and next update time. Avoid speculation and avoid claiming data is unaffected until checked. Notify customers/vendors and authorities as counsel requires. Document timeline, decisions, evidence, impact and follow-up actions. Contact tree, jurisdictional obligations and notification deadlines require founder/legal input; this plan has not been rehearsed.
