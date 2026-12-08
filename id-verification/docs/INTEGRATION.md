# Integration contract

## Verification endpoint

`POST {IDV_BASE_URL}/api/v1/id-verification`

Headers:

```http
Authorization: Bearer <fresh Firebase ID token>
Content-Type: application/json
```

Request (strict envelope; JPEG or PNG bytes, not a data URL):

```json
{
  "student": {
    "studentNumber": "00-00123",
    "firstName": "Given Names",
    "middleInitial": "M",
    "lastName": "Family Name",
    "suffix": ""
  },
  "imageBase64": "<base64>"
}
```

`middleInitial` and `suffix` may be empty. Student numbers are exactly `NN-NNNNN`; leading zeros are
significant. Names use Latin-v1 normalization: Unicode diacritics/case/punctuation/space are
normalized, but missing names, reordered given names, edit distance, and OCR `O`/`0` substitution are
never inferred.

Captures do not need to be squared to the card. The front may be rotated, off-centre, hand-held, or
inside a lanyard: the server reads the number and name wherever they appear and requires the school
crest or the exact school heading. Border alignment, guide placement, template colors, the program
strip, and the municipal seal are measured for diagnostics only. See
[relaxed alignment matching](RELAXED_MATCHING.md) for thresholds and residual risk.

Success:

```json
{
  "outcome": "verified",
  "receipt": "<RS256 JWT>",
  "expiresAt": "2026-11-16T12:10:00+00:00",
  "templateId": "cdm-front-v1",
  "requestId": "<UUID>"
}
```

Failures have a stable `outcome`, `code`, safe user-facing `message`, and `requestId`. Relevant status
codes are 400 (shape/base64), 401 (token), 403 (unverified email/origin), 413 (size), 415 (media), 422
(`retake` or `unmatched`), 429 (quota/busy), and 503 (timeout/storage/kill switch). Honor `Retry-After`.
Do not expose raw OCR text, matching scores, or internal exceptions to users.

Limits: 4 MiB JSON body, 3 MiB decoded image, 12 megapixels, JPEG/PNG only, front side only.

## Receipt format

Header:

- `alg`: `RS256`
- `typ`: `monteai-idv+jwt`
- `kid`: configured signing-key ID

Claims:

- standard: `iss`, `aud`, `sub`, `iat`, `nbf`, `exp`, `jti`
- binding: `email`, `email_verified`, `student_number`, `name_key`
- policy: `purpose=student-registration`, `version=1`, `name_normalization=latin-v1`, `template_id`

The JWT is signed, **not encrypted**. Treat it as sensitive personal data even though it expires after
600 seconds. Never decode or inspect it on clients, or store it in local/session storage, URLs, crash
reports, analytics, or logs. Only the server validates its claims; clients keep an opaque per-signup
receipt and use the separate expiry field for bounded registration-only retry.

## `/auth/register` enforcement (implemented in the main API)

The ASP.NET API accepts personal student emails only with a verified Firebase identity and a valid
`idVerificationReceipt`. Faculty still require `@pnm.edu.ph` and do not submit an ID receipt.
The following controls are implemented; production rollout and migrations require separate approval:

1. Allow personal email syntax for students; keep the faculty policy unchanged.
2. Validate signature using a configured public key selected only from an allowlist by `kid`.
3. Pin `RS256`, `typ`, issuer, audience, purpose, version, normalization version, and an allowed active
   template. Reject missing/extra semantic variants; allow only small clock skew.
4. Require an authenticated Firebase user with verified email. Match receipt `sub` to token UID and
   match normalized receipt email to both token email and registration DTO email.
5. Normalize DTO name/student number independently and compare exact values with `name_key` and
   `student_number`. Require `role == Student`.
6. Consume `jti` exactly once in Azure SQL with a unique constraint, in the **same transaction** as
   student creation. Do not use an in-memory cache or call this Function for introspection.
7. Make retries idempotent: if the same UID/JTI already committed the identical registration, return
   the existing result; reject reuse for any different UID or payload. Rollback must leave neither the
   student nor consumption row committed.
8. Redact the receipt from ASP.NET request logging and model-validation diagnostics.

Key rotation order: configure the new public key in the main API, deploy the new signer/key ID, wait at
least the receipt TTL plus clock skew, then remove the old public key.

## Client status and sequence

Shared orchestration lives in `packages/api/src/auth/studentSignupFlow.ts`. The original **Phase 3:
Shared UI + web** now has browser RAM capture, email/ID sequencing, receipt-bearing registration, and
offline runtime coverage. On **2026-11-22**, after separately approved local phone/web setup, the user
confirmed successful registration and reported testing it. This is happy-path evidence, **not full live
acceptance**; no new independent SQL counts or dedicated privacy/fault observations were taken. See
[web signup acceptance](WEB_SIGNUP_ACCEPTANCE.md) for the exact local target, approvals, and remaining
matrix. [Original Phase 6 release checks](RELEASE_CHECKS.md) pass offline; Azure deployment is deferred.
Desktop student capture and native iOS remain deferred/unsupported.

The Android implementation uses `apps/mobile/components/StudentIdCapture.tsx` and is user-confirmed
working, with the limited recorded live evidence below. Its documents call that integration “Phase 3”;
that is **original Phase 5: Mobile integration**, not a replacement for the original six-phase plan.
Android/native/signing sources are unchanged by the web work, and further device testing is stopped.

1. Collect structured registration details and separately accept the privacy notice and terms. Reading,
   dismissing, or pressing Back in a notice is not acceptance. Create/resume the owned Firebase account.
2. Send the Firebase verification email and wait for verification. A pending signup, including a restored
   verified Firebase account, is not a normal application session or a completed API registration.
3. Reload the owned account and force-refresh its Firebase ID token. Confirm the structured name and
   exact `NN-NNNNN` student number against the printed front of the ID before explicitly opening the camera.
4. After user-granted camera permission, capture **front only** into RAM using the platform path. Android
   first acquires native screen protection; browsers cannot prevent screenshots or screen recording and
   explicitly disclaim that guarantee. Close the preview after encoding without cancelling the JPEG's
   cleanup owner.
5. Verify using a fresh Firebase token, never an MFA session JWT. Only verification HTTP 401 gets one
   fresh-token retry. `retake`/`unmatched` discard the image and require an explicit new capture; quota
   cooldowns never start automatic verification. There is no gallery/file fallback or liveness step.
6. On success, immediately submit the closure-held receipt to `/auth/register` with a fresh Firebase
   header. Wipe owned image/request/response references; never decode the receipt or put it in UI state,
   context, storage, navigation, diagnostics, or analytics.
7. An uncertain registration failure may offer an explicit **registration-only** retry with the same
   unexpired receipt and exact unchanged draft. No new OCR request is made. Expiry, any draft edit,
   cancellation, background/window/route blur, sign-out/account switch, or unmount discards verification.
   Restored focus or permission never automatically reopens the camera.
8. Promote the completed session only for the still-owned signup. Keep the route alive until capture
   cleanup finishes before navigating; cancelled late camera/service results cannot promote a session.

The capture/encoding watchdog remains 15 seconds. Browser and Android signup give only the post-encoding
consumer 50 seconds around the controller's 45-second verification/registration budget; the isolated
Phase-2 proof retains its total 15-second deadline. Further allocations remain blocked until cancelled
actual cleanup settles, including across route remounts. Browser restore/email recheck/resend use a
15-second no-pixel watchdog; Firebase preparation, faculty registration, and started owned sign-out use
a 45-second work budget. A timeout returns promptly but does not release real cleanup admission.

### Browser memory capture and web opt-in

`apps/web/src/pages/Register.tsx` opts into shared `RegistrationForm.studentIdVerification`, wired by
`apps/web/src/lib/registrationService.ts`. Omitting that opt-in, as unchanged desktop callers do, stops
student signup at unsupported capture with no file alternative. `PendingRegistrationGate` wraps web
protected/profile routes before they mount; a cached profile cannot promote a pending signup.

`packages/ui/src/components/auth/idCapture/browserMemoryCamera.ts` requests audio-free `getUserMedia`
with maximum dimensions **2560 × 2160** (under 6 MP), assigns only `video.srcObject`, and maps the portrait
**720/1120** guide through `object-fit: cover` / centered, unmirrored preview coordinates. Before any
canvas allocation, actual input must be at most **12 MP / 6000 pixels per edge** and the crop must meet
the minimum output resolution. It draws directly into an unattached bounded canvas and calls
`toBlob("image/jpeg", 0.86)`: JPEG at most **2 MiB / 1600 pixels per edge**, with a shorter edge of at least
**450 pixels**. There is no `takePhoto`, gallery/file input, image URL, full-frame intermediate canvas,
capture-then-delete fallback, or OCR/image persistence path.

Mutable JPEG bytes are overwritten and the canvas is reset only after its encoder actually settles.
Media, pixels, encoded data, and receipts remain per-session/per-signup; cross-remount admission stores
only an opaque lease and cleanup notifications. A remount stays at a blocked form until earlier work
finishes, then restores an **unconfirmed, closed** ID stage. Focus or permission restoration never opens
the camera. Modal close aborts synchronously, before the exit animation.

Web configuration uses `VITE_ID_VERIFICATION_ENDPOINT` as the full verification URL,
`VITE_API_BASE_URL` as the main API base, and exactly `VITE_USE_MOCK=true` for explicit mock mode. Both
services use the same toggle; missing/malformed live configuration and service failures never fall back
to mock. Mock signup still checks Firebase and uses camera capture if explicitly opened, but does not
upload the ID or register a live profile. Browser secure-context, certificate, and exact-origin/CORS
requirements are not bypassed. The approved phone/web run used loopback **5173 / 7073 / 5086** through
ADB reverse and local **`MonteAI_RegistrationDev`**, not the ordinary nonlocal-SQL API on 5084. HTTP
loopback camera support is development evidence, not production TLS readiness. Further live setup or
configuration changes require separate approval; do not use the legacy receipt-displaying `demo/`.

### Deferred Azure configuration handoff

The existing template compiles offline and the whitelist ZIP passes its technical content/hash audit.
Neither has been deployed. Package license/attribution review and the production gates remain open;
direct Core Tools publishing is not yet audited for local Azurite exclusions. See
[deployment and operations](DEPLOYMENT.md) for the later-only configuration checklist.

When separately approved, production clients use the deployed **full** verification endpoint and their
approved main API's `/api/v1` URL with explicit real mode. The main API must trust only the separately
provisioned signer's public key, exact deployed issuer/audience, 600-second maximum lifetime, 30-second
skew, and `cdm-front-v1`. Never copy the private signing key or quota HMAC key into a frontend or the
main API. Confirm the intended production database and approve the existing registration migration
separately before enabling student signup. A build with the current local web endpoints is not a
production frontend artifact.

### Android status and recorded evidence

Android signup explicitly rereads camera permission on foreground/focus, before opening, and on manual
check. Permission requests remain user-operated: requestable denial permits another **Allow camera**;
permanent denial offers **Open Android settings** and **Check camera permission**. Neither restoration
nor a getter opens the camera. Bounded `pictureSize` reconfigures one native view with a stable ref;
capture waits for current readiness and guide layout. A separate 15-second preview-start watchdog
allocates no still. Cancellation controls name the active stage and visibly wait for real cleanup.

Ordinary Expo `takePictureAsync` can create a cache file even without gallery access.
**Capture followed by file deletion does not meet this project's no-persistence requirement.** Keep
`expo-camera` pinned to **17.0.10**, with `pictureRef: true`, `skipProcessing: false`, `exif: false`, and
`base64: false`; `skipProcessing: true` writes a cache file even with `pictureRef`. The local encoder
accepts `SharedRef<Bitmap>` directly and has no save/URI/file path. Preserve the portrait **720/1120**
guide, default `FILL_CENTER`, no camera `ratio` prop, bounded requested/actual frames, and bounded JPEG.
See [the Phase-2 source audit and accepted physical-camera evidence](ANDROID_CAPTURE_PROOF.md).

The Phase-2 proof passed on **2026-11-19** on the tested TECNO LJ8k (Android API 35), but made no
verification/registration request. Android integration (internal Phase 3 / original Phase 5) synthetic
coverage, configuration prerequisites, privacy limits, and the live matrix are recorded in
[Android signup acceptance](ANDROID_SIGNUP_ACCEPTANCE.md).
The first user-operated happy path passed on **2026-11-22** with reported registration completion and
guarded local counts of **1 student / 1 receipt consumption** from a zero baseline. A subsequent bulk
**ALL PASSED** report also identified prompt-denial recovery, cancellation-control, and first-preview
problems; it is not full sign-off. At the Android handoff, the follow-up had passed **191 signup /
62 registration / 50 capture** offline tests on 2026-11-22, plus all typechecks and lint with only
existing warnings. These are historical Android results, not the final web-phase run counts.
After approved preview-only preflight and handoff, the user reported **All is working now** and asked to
move on. The camera UI issues are recorded as user-confirmed resolved without inventing structured
per-branch results; further device tests are stopped. The physical black-preview cause remains unproven.
Other live scenarios and dedicated fault/privacy/cleanup observations remain separately unevidenced;
the general confirmation does not pass them. No Azure deployment or production database change is
authorized by either phase.

The server remains authoritative: client-side email verification, pattern checks, and capture guides
are usability checks, not security controls.

## Phase 1 shared foundation

- `RegistrationDraft` and `StudentRegistrationDraft` explicitly list persistable details, independently
  of the receipt-bearing `RegisterUserRequest`. `toRegistrationDraft`/`toStudentRegistrationDraft` also
  whitelist primitives at runtime; never serialize a request DTO directly.
- Web/desktop pending storage rewrites valid legacy drafts without unknown/receipt/password fields and
  removes invalid drafts. Mobile uses the same projection and sanitizes saved details on restore/read.
  Missing legacy consent is never silently accepted. Shared/web and Android signup each require
  separate explicit consent actions using the current privacy/terms versions (`2026-10-23` for both).
- `createRegistrationReceiptStore` creates a per-signup closure, not a global store. It refuses expired
  or over-600-second receipts and drops receipts on an identity mismatch or expired `get`. Do not decode
  the JWT on clients. Call `clear` on success, any identity edit, cancellation, sign-out, and unmount;
  retry registration with the same valid receipt only when the original payload is unchanged.
- `createFirebaseTokenAccessors(auth).getFreshFirebaseIdToken` waits for Firebase restore, reloads the
  user, then calls `getIdToken(true)`. ID-verification config requires this Firebase-only provider, not
  the generic MFA-preferred `getAuthToken`. The verification transport retries only an HTTP 401 once.
- Shared registration supplies an explicit fresh Firebase `Authorization` header. API interceptors
  preserve it and do not substitute MFA credentials on a 401. Registration returns `RegisterUserResponse`
  (the created/existing profile), not a boolean.
- Registration and verification errors contain only static safe messages/codes/status/cooldown fields,
  never Axios request/config/response objects, causes, captures, OCR, or receipts.

### Local main-API trust

Configure these in the gitignored `server/appsettings.Development.json`, then restart the API:

```text
IdVerification:Issuer                              = exact local signer's normalized issuer
IdVerification:Audience                            = monteai-registration (or the matching local value)
IdVerification:PublicKeys:0:KeyId                    = local signer's key ID
IdVerification:PublicKeys:0:PublicKeyPemBase64        = base64 of the matching public PEM
IdVerification:MaximumReceiptLifetimeSeconds        = 600
IdVerification:ClockSkewSeconds                     = 30
IdVerification:AllowedTemplateIds:0                 = cdm-front-v1
```

Verify the public key matches the active signer before trusting it. Do not copy the private signing key
into the API, silently replace existing development keys, deploy, or run production migrations as part
of local foundation work. The separately approved 2026-11-21 development-only rotation is recorded in
[the Android acceptance setup](ANDROID_SIGNUP_ACCEPTANCE.md#approved-local-live-setup-2026-11-21).
Production must use separate signing/HMAC material and its deployed issuer.

Android additionally requires `EXPO_PUBLIC_ID_VERIFICATION_ENDPOINT` as the **full** verification URL
and `EXPO_PUBLIC_API_BASE_URL` as the main API's `/api/v1` base URL. Verification and registration share
`EXPO_PUBLIC_USE_MOCK`; real service failures or missing live configuration never fall back to mock.
See [the mobile setup instructions](../../apps/mobile/README.md). The recorded development audit found
the verification endpoint missing and the API database nonlocal. The approved local acceptance process
now uses isolated loopback endpoints and a dedicated local database; normal development configuration
is not redirected. Other live targets still require separate endpoint/database and key approvals.

### Local regression checks

From the repository root (Node >=22.15 and the existing Python/.NET dependencies):

```powershell
pnpm test:registration
pnpm test:capture
pnpm test:signup
node --import ./tools/tests/typescript-loader.mjs --test --test-reporter=spec ./tools/tests/web-signup-runtime.test.mjs ./tools/tests/browser-memory-camera.test.mjs ./tools/tests/web-registration-transport.test.mjs
pnpm build:web
pnpm typecheck:all
pnpm lint
git diff --check

# Opt-in real Python signer -> real ASP.NET controller, with synthetic Firebase auth and SQLite :memory:.
$env:MONTEAI_IDV_CONTRACT_PYTHON = (Resolve-Path id-verification/.venv/Scripts/python.exe).Path
# Optional: also check the existing local signer against server/appsettings.Development.json public trust.
$env:MONTEAI_IDV_CONTRACT_LOCAL_SETTINGS = "1"
dotnet test server/server.Tests/server.Tests.csproj
```

Two `IDVerificationContract` tests use an ephemeral Python RSA key and redirected process pipes.
A third, separately opted-in test uses the existing development signer and the API's configured public
trust, still with SQLite `:memory:` and synthetic Firebase authentication. The contract fixtures do not
write minted receipts/private keys/captures to files or test output, and existing signing/configuration
files are never rewritten. **Build outputs can contain copied local settings and synthetic test keys**;
keep them private and ignored, and never upload `bin/` or raw diagnostics. Phase 6 used a separate
private output directory under `server/server.Tests/bin/`, `--no-restore`, clean Testing environment,
and suppressed raw diagnostics so the running server's normal binaries/services remained untouched.
Without the interpreter variable, all three tests are skipped; without the local-settings flag, only the
third is skipped. This proves signature/claim interoperability and registration/idempotency,
**not** a live Firebase account, OCR scan, camera UI, or Azure deployment.

`pnpm test:signup` runs shared orchestration/transport, mobile helper, and actual React TS/TSX runtime
regressions. The runtime uses pinned development-only `react-test-renderer@19.1.0`, synthetic
native/Firebase/service boundaries, in-memory storage, and network-blocking adapters. It also exercises
the real MFA storage/refresh module and account-bound security settings. It is not live Android signup
acceptance; see the Android acceptance document for historical counts and separately unevidenced live
checks. Further device testing is stopped.

The separate web command runs the actual shared React form/ID stage, `App`/`Register` route tree, and
web transport sources with explicitly synthetic Firebase, media/DOM/history, and HTTP boundaries. It
uses existing `react-test-renderer` / React **19.1.0**; the actual web build checks its React **19.2.7**
dependency graph. These checks neither launch a browser nor prove live capture/privacy acceptance.
The web suites block unhandled HTTP/fetch and unexpected React/payload diagnostics. See
[web signup acceptance](WEB_SIGNUP_ACCEPTANCE.md) for the final evidence and remaining live checks.

From `id-verification/`, run `python -m pytest` and `python -m ruff check .` using its virtual environment.
The four Table integration tests require an explicitly local `IDV_TEST_TABLE_CONNECTION_STRING`; they
create and remove only randomly named `IdvTest...` Azurite tables, not the application's quota table.
