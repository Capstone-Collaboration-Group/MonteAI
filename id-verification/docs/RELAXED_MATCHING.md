# Relaxed alignment matching (`cdm-front-v1`)

Status: **pilot**, template `cdm-front-v1`, `matching.mode = "relaxed"`.

The original matcher required the capture to be squared to the card border. Photos taken by hand,
inside a lanyard, at an angle, or slightly outside the camera guide failed on geometry even when the
name and number were perfectly readable. This change keeps the identity check strict and makes the
geometry advisory.

## What still decides the outcome

A capture verifies only when **all** of these hold:

1. the printed `NN-NNNNN` number is read and equals the registration number;
2. the printed name is read and equals one of the three accepted orders of the registration name;
3. the school crest is matched, **or** the exact `COLEGIO DE MONTALBAN` heading is read.

The name and number may appear anywhere on the front of the card. Fixed template regions are no longer
used to scope them.

## What became advisory

| Signal | Before | Now |
| --- | --- | --- |
| Card quad detection | ≥0.20 of frame, aspect 0.52–0.80, score ≥0.40, else `card_not_found` | triggers a retry on the full frame when it fails |
| Perspective warp accuracy | required for every region box | only improves OCR; a poor warp is retried unrectified |
| Green header / yellow curve / program strip | enforced (`minimum_fraction` 0.50/0.40/0.45) | recorded in metrics only |
| Program strip hue | yellow 15–40 only | widened to 5–40 so orange Computer-Engineering strips are recognised |
| Municipal seal | required at 0.42 | not required (it is often covered by the signature or glare) |
| Crest position | fixed template offset at 0.48 | searched across the header at 0.34, multi-scale |
| Sharpness | Laplacian ≥30 | Laplacian ≥8 (blank/near-blank frames only) |
| Name/number confidence | 0.90 each | 0.72 each |

## Implementation

- `verification/pipeline.py`
  - `read_number()` scans OCR lines for `NN-NNNNN`. Lines carrying the `STUDENT NUMBER` label win
    over the rest of the card, so a stray dashed value cannot make the read ambiguous. An ambiguous
    read (two different numbers) is `number_unreadable`, never a guess.
  - `read_name()` slides a token window over the OCR text in reading order and compares with spaces
    removed. The window size varies by one token in each direction, which absorbs a detector merging
     (`MARIASOFIA`) or splitting (`MARIA SOFIA` + `C. DELA CRUZ`) a line. The compared characters must be
    identical, and `size - 1` is still a full character match — no name part is ever missing.
  - `match_relaxed()` enforces the number first, then the name. A confidently read (≥0.90) but
    different number is `student_number_mismatch`; an unreadable or ambiguous one is `number_unreadable`
    (retake).
  - `_card_evidence()` accepts the crest **or** the exact heading. The crest is only scanned when the
    heading is missing, so a readable heading keeps the warm request near the old latency.
  - `verify()` retries the unrectified frame once when a `retake` is caused by a bad warp. `unmatched`
    results are never retried, so a foreign card cannot be rescued by a second pass.
- `verification/images.py`
  - `locate_card()` gained `minimum_score`, `minimum_area`, `aspect`, `frame_aspect`, and `required`.
    Defaults are the original strict values, so the strict path is unchanged.
  - `logo_score()` bounds and downsamples the search area before multi-scale matching, keeping the
    crest search in the same cost class as the old fixed-offset comparison.
  - `quality_score()` accepts an optional region.
- `templates/cdm-front-v1.json`
  - new `matching` block, `relaxed_minimum_confidence`, and `artwork.*.required`.
  - the template **id is unchanged** because it is bound into receipts and allowlisted by the main
    API. Set `"mode": "strict"` to restore the previous acceptance rules without touching code.

## Measured behaviour

Synthetic end-to-end runs (real packaged OCR and real crest matching, synthetic artwork only):

| Capture | Result |
| --- | --- |
| Card placed off-centre, rotated in a larger frame | verified, crest 0.509 |
| Same card, off-axis plus Gaussian blur and JPEG q72 | verified, crest 0.518, sharpness 137 |
| Same capture, different registered student number | `unmatched:student_number_mismatch` |

Warm local latency was 1.92–1.99 s when the heading was unreadable and the crest had to be searched.

### Real-capture calibration (`docs/For-ocr`, 22 photos)

`tools/ocr_probe.py` runs the packaged OCR and the real matcher helpers over a folder of photos and
prints per-image evidence; it writes nothing and trains nothing. Results on the 22 supplied front-ID
photos:

| Signal | Measured |
| --- | --- |
| decoded | 22/22 |
| card located | 22/22 |
| printed number read | 19/22 |
| school heading read | 18/22 |
| crest ≥ 0.34 | 22/22 |
| accepted evidence (crest or heading) | 22/22 |

Two captures verified end to end with their matching registration details (name confidence
0.955–0.984, number confidence 0.956–0.997). Retesting one with the correct number but a different
registered name returned `unmatched:student_name_mismatch`. The full-frame retry recovered printed
numbers for three captures whose numbers were unreadable in the rectified warp.

The floor that rejected legible cards was `min(width, height) < 450` in `decode_image`. Native-resolution
OCR reads `401x590` and `417x651` captures at 0.93–0.997 confidence, so the floor is now
`MIN_IMAGE_SIDE = 380` (`verification/config.py`) and is shared with the two card-location short-side
checks. Larger sources are still capped by `MAX_PIXELS`/6000 px and the Laplacian floor.

## Residual risk

- A printed or photographed copy of a card still passes; there is no liveness, hologram, UV, or
  back-side check. This was already true before the change.
- Alignment and the seal no longer contribute evidence, so a cropped fragment showing only the header
  crest, the name, and the number can pass. Manual review remains the recovery path.
- Lower confidence floors (0.72) trade some rejections for a higher chance of a misread name. The
  exact-match requirement against registration still blocks a misread name from verifying.
- The supplied-photo pilot is not independent accuracy evidence. Held-out false-accept/false-reject
  measurement remains an open release gate.
