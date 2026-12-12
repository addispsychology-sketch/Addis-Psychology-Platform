# Assessment implementation and clinical release

## Local review update

Questionnaires now open as dedicated `/assessments/preview/[slug]` pages rather than native-dialog overlays. The route is restricted to development on loopback hosts. A large articulated human guide sits beside the questionnaire on desktop and above it on mobile. The saved-record runner uses the same side-by-side companion layout. Result explanations cover the construct, scoring method, limitations, local evidence scope, next discussion, and a review of the submitted responses. No new diagnostic logic or thresholds were added.

The directory uses numbered editorial rows and an area selector instead of repeated cards. Assessments is a main navigation destination. The conversation top-bar assessment shortcut has been removed. Therapist assignment, client completion and result review run inline inside the conversation, including the local demo. No answers or scores enter URLs or browser storage.

Design research included Mental Health America's screening directory and staged questionnaire: https://screening.mhanational.org/screening-tools/ . BetterHelp's live intake could not be directly inspected because it required bot verification. No proprietary design assets were copied.

The library now provides 14 development-only, memory-only questionnaire previews: PHQ-2, PHQ-9, GAD-2, GAD-7, ASRS v1.1 six-question screener, PC-PTSD-5, DASS-21 and AUDIT-C. `/assessments/demo-chat` shows both sides of a simulated therapist invitation and completion. The preview endpoint returns 404 in production and for non-loopback hostnames. It never saves responses or sends notifications. The real authenticated, persistent workflow remains separate.

Four additional disabled drafts (GAD-2, ASRS-6, PHQ-9 and AUDIT-C) are in the database/admin library. PHQ-9 and AUDIT-C remain blocked from clinical approval pending their respective safety/administration setup. PC-PTSD-5 and DASS-21 are local review forms only: trauma gating and DASS clinician-only subscale interpretation require additional production workflows. Local preview availability does not mean clinical approval.

ASRS preserves five response options and item-specific shaded thresholds, counts positive items rather than summing 0–4 responses, and is excluded from symptom-change charts. PC-PTSD-5 stops after a negative exposure answer. AUDIT-C stops at Never on consumption frequency. DASS-21 does not show automated respondent scores or interpretations, following the developer guidance. PHQ-9 item 9 shows separate safety information regardless of the total; this is not a staffed clinical pathway.

Additional sources and rights:

- ASRS developer and copyright-holder terms (including electronic/commercial use with attribution): https://license.tov.med.nyu.edu/product/asrs6Qscreener
- Trauma screen original form and gating: https://www.ptsd.va.gov/professional/assessment/documents/pc-ptsd5-screen.pdf
- DASS original form: https://www2.psy.unsw.edu.au/dass/Download%20files/Dass21.pdf
- DASS online-administration and interpretation guidance: https://www2.psy.unsw.edu.au/dass/DASSFAQ.htm
- Ethiopian Amharic DASS student evidence: https://pmc.ncbi.nlm.nih.gov/articles/PMC11311882/
- AUDIT-C public-domain form: https://sbirt.publichealthcloud.com/resources/sbirt/Public%20Resources/Screening%20Tools/AUDIT-C.pdf

Six missing categories now have complete questionnaires: OCI-R (18 items, sum 0–72, threshold 21, six subscale sums); K10 (10–50, ABS categories 10–15/16–21/22–29/30–50); ERQ (two separate 1–7 means, no overall total or diagnostic cutoff); CSI-4 (0–21, threshold below 13.5); Stanford Sleepiness Scale (one original seven-choice state-alertness item, not an insomnia diagnosis); IPIP Joyfulness (10–50, five reverse-keyed items, descriptive mean only). These six are disabled database drafts pending authorized clinical review: 12 database drafts and 14 local previews total. Results lead with a short score-specific summary; detailed interpretation is expandable.

Sources/permissions:
- OCI-R: https://ictp.uw.edu/sites/default/files/didactic_files/UWPACC%202022_06_30%20Cowley%20OCD.pdf
- K10 developer: https://www.hcp.med.harvard.edu/ncs/k6_scales.php ; ABS scoring: https://www.abs.gov.au/ausstats/abs@.nsf/Latestproducts/34333D54F054CE51CA2579D50015D786
- ERQ public-domain scoring: https://www.cmu.edu/common-cold-project/measures-by-study/psychological-and-social-constructs/other-psychological-measures/emotion-regulation.html
- CSI-4 author lab: https://couples-research.com/measures/
- Stanford Sleepiness: https://site.thoracic.org/assemblies/srn/sleep-related-questionnaires/sss
- IPIP permissions/key: https://ipip.ori.org/newPermission.htm ; https://ipip.ori.org/newMPQKey.htm

The new server migration calculates immutable instrument-defined sum/mean subscales and stores a null total for profile-only ERQ. Metadata notes that the exact English digital forms lack established Ethiopian validation. No proprietary PSS, WHO-5, ISI or DERS questions were reproduced under assumed rights.

The homepage therapy scene replaces the four artworks with animated seated human characters. It supports pause, offscreen suspension, and reduced motion. It has no narration.

## Initial clinical scope

PHQ-2 and GAD-7 are original English adult instruments. Both are seeded as disabled drafts. An authorized administrator must review the exact questions, scoring, permissions, target population, local evidence, and safety implications, then record a clinical review in Admin → Assessment library before enabling public or therapist use. This implementation does not provide clinical sign-off.

Sources:

- Developer instructions, reproduction permissions, PHQ-2 threshold, and GAD-7 bands: https://manual.jointcommission.org/pub/BHCInstruments/RomInstr00054/instructions_PHQ.pdf
- Original English GAD-7 form: https://cdn.bad.org.uk/uploads/2023/10/19174000/GAD-7_English.pdf
- Original PHQ-2 study: https://pubmed.ncbi.nlm.nih.gov/14583691/
- Ethiopian primary-care PHQ-2 evidence: https://pubmed.ncbi.nlm.nih.gov/26226431/
- Ethiopian university-student GAD-7 evidence: https://pubmed.ncbi.nlm.nih.gov/34851681/

The Ethiopian studies do not validate every population, English digital administration, or an Amharic translation. No translated questionnaire is invented here. PHQ-9 and other self-harm instruments must wait for an agreed, staffed safety-response protocol; the approval API blocks instruments marked as requiring one.

## Connected workflows

- `/assessments`: public evidence library; authenticated consent-based completion and saved history.
- Therapist portal → Assessments, or existing conversation → Send assessment: searchable approved library and private invitation cards.
- Results: official deterministic server scoring, supportive animated character, evidence and limitations, therapist discovery, explicit sharing or withdrawal, deletion.
- Admin → Assessment library: documented approval, availability, metadata, new immutable versions, and aggregate usage without client responses.

## Privacy and operations

Responses are not written to browser local storage. RLS protects record metadata; response and audit tables have no browser privileges. Authenticated server reads verify ownership or actual assigning therapist plus completed-result sharing consent, and audit access. Submission uses a service-only transactional database function with row locking, optimistic revisions, required-answer checks, instrument-defined option scores, and immutable completed responses. Assignment and its generic notification message are atomic.

Drafts expire after 30 days and completed records after 365 days. The existing authenticated notification worker calls the service-only retention function. Content-free audit records expire after two years. Verify that the existing worker remains scheduled in production. Provider backup retention must be reviewed separately; deleting a live record does not erase provider backups immediately. Clinical owners should review retention and consent wording before launch.

## Verification

`npm test` includes real isolated Postgres-compatible tests for official scoring boundaries, invalid/missing answers, RLS, blocked direct answer access, consent, revisions, immutable results/versions, therapist assignment, generic notification creation, and retention. No live client responses are generated for tests. Signed-in browser acceptance testing with designated client, therapist, and administrator accounts remains part of clinical release.
