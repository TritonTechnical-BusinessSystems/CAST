---
status: active
read-when: Asking why a product decision was made, or before revisiting one; recording a new decision.
related: [README.md, ../rules/how-we-build.md]
updated: 2026-11-18
---

# Decision log

One entry per decision: `D-NN`, the date, the decider's words, and the rules it made or changed.

### D-01 — HELM replaces CAST; CAST stays stable until then (2026-10-17)

- **Decided by the owner:** HELM (project helm, code TRT-HELM), Triton's new CRM and platform, replaces CAST once CAST's functions are folded into HELM. CAST stays running for reference until then, then is retired; `trt-cast-01` becomes HELM's server. "Keep CAST stable, and avoid starting large new CAST features without checking with Matt, since the work will move to HELM."
- **So:** nothing on `trt-cast-01` changes now. Matt is asked before any large new CAST feature; fixes and small changes continue.
- **Rules made or changed:** none.

### D-02 — ConnectWise API member is named app_HELM (it was app_CAST) (2026-10-17)

- **Decided by the owner:** Matt gave the member the name app_HELM; the key and client ID are unchanged.
- **So:** CAST's live app keeps working; its ConnectWise activity shows as `app_HELM`. The changelog and older notes that say `app_CAST` record the name at the time.
- **Rules made or changed:** none.
