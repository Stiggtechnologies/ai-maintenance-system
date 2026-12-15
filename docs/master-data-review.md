# Master data review | Local draft

## Existing boundaries

The Data Steward assessment (C1.12) checks registered assets for site, area, system and functional-location completeness and evaluates failure-code and quality evidence. Its assigned reviewer can record dispositions. It deliberately cannot modify source records. C2.20 handles three maintenance transaction operations under separate approval. None applies a master-record patch.

## Review a mapped export

In Integrations, open Data Governance and expand SAP master data review. Explore sample exercises all nine mapped file types. For local data select the baseline CSVs together. Use an approved local environment and de-identified sources. Files must have the exact headers shown. Keep IDs as text. The key is organizational scope, file type and source ID. Within a file use distinct, stable composite IDs when source identity includes version, alternate, item or validity. The loader trims surrounding whitespace. It never equates an export identifier with an internal asset UUID.

Expand a row for its fields. Propose a field correction with an evidence reference. A blank value proposes clearing the field. Check the recalculated findings and download the draft. Reopen the original extracts and restore the draft to resume. Fingerprints bind the draft to the source bytes. They do not authenticate authors or establish approval. Compare an independently produced, later set with the same scope. Check matching field values separately from remaining warnings. Inspect missing, new and ambiguous keys in the full downloaded report. The comparison includes every row. The screen limits the exception summary to 50.

## Independent review of proposed edits

Use a dedicated Data Steward assessment for the relevant domain. Only the assessment creator can assign the draft. The assignment also allows reviewing the assessment’s other findings. Select a different eligible reviewer, enter a nonsensitive note and assign the seven-day review. Give that person the assessment identifier, the original files and the downloaded draft through an approved channel. No email is sent. The reviewer opens the original CSVs, restores the draft, selects the same assessment and checks the assignment. Compare the edit list against the underlying evidence before accepting or rejecting. A revised package needs a fresh assessment.

The browser computes SHA-256 over an ordered list of file hashes and scoped draft fields, including values and evidence references. The service records the fingerprint, domain version, reviewer, timestamps and notes on existing append-only records. No source CSV or raw correction fields are sent by this action. Notes are visible inside the organization. Never include source values or personal data in them. Tenant, roles, reviewer identity, domain version, deadline and uniqueness are checked in the database. The database receives a digest from the caller. It cannot attest that the caller inspected the files or that the extract matches current SAP state. A review is advisory and cannot release work. The comparison, later extract, reports and unrelated assessment findings are outside the fingerprint.

Run `bash scripts/test-master-draft.sh` with a local PostgreSQL installation to test the migration against original Data Steward tables and triggers with fixture identity and domain dependencies. The component tests simulate the service. Full Supabase migration replay and signed-in multi-user acceptance are still required.

## Scope and release boundary

The browser holds transient draft data. Review logs contain source values. The new authenticated review function records assignments, dispositions and audit entries. It adds no SAP execution privilege. No direct ingest, automatic merge, interval optimization, field authorization or regulatory conclusion follows from these checks. Similar serials and repeated parts are candidates for human inspection. Unit conversions, alternate BOMs and valid multi-strategy plans require domain review. Partner keys are opaque. Accounts and centres support hierarchy and reference screening, without financial posting or validation of business configuration.

Before real acceptance obtain the customer-approved system, domain list, stable source mappings, scoped permissions and acceptance fixtures. Bind proposals to the canonical governed request and independent reviewer with tenant isolation, field-level allowlists, current-version checks, immutable evidence and expiry. Prove an approved test batch in a customer-authorized nonproduction system including refusal, partial failure, safe retry, reversal and independent reread. Reconcile counts, values, changes outside scope and unresolved exceptions against agreed controls. No production write until these gates pass. To withdraw the feature, remove the review mount and revoke authenticated execution of review_master_draft. Retain existing immutable receipts.
