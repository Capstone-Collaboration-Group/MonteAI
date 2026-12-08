import json
import math
import re
import threading
import time
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from .config import PIPELINE_TIMEOUT_SECONDS, ROOT
from .errors import VerificationError, retake, unmatched
from .identity import DASHES, StudentIdentity, normalize_name, normalize_number
from .images import crop, decode_image, locate_card, logo_score, quality_score
from .ocr import OcrReader, TextLine

NUMBER_PATTERN = re.compile(r"(?<![\w-])[0-9]{2}\s*-\s*[0-9]{5}(?![\w-])")
# A confidently read but different value is treated as the wrong card; a low
# confidence read is treated as unreadable print. Never a silent acceptance.
MISMATCH_CONFIDENCE = 0.90
# Text that belongs to the card itself, not to the printed identity.
CARD_FURNITURE = ("BACHELOR", "STUDENT", "SIGNATURE", "KASIGLAHAN", "VILLAGE", "COLLEGE")


def artwork_similarity(image: np.ndarray, reference: np.ndarray) -> float:
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    gray = cv2.equalizeHist(gray)
    ref = cv2.equalizeHist(cv2.cvtColor(reference, cv2.COLOR_BGR2GRAY))
    best = 0.0
    try:
        if gray.std() < 12:
            return best
        for scale in (0.65, 0.8, 0.9, 1.0, 1.1, 1.2, 1.35):
            resized = cv2.resize(ref, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
            if resized.shape[0] > gray.shape[0] or resized.shape[1] > gray.shape[1]:
                continue
            correlation = cv2.matchTemplate(gray, resized, cv2.TM_CCOEFF_NORMED)
            score = float(cv2.minMaxLoc(correlation)[1])
            if np.isfinite(score):
                best = max(best, score)
        return best
    finally:
        gray.fill(0)


def joined_text(lines: list[TextLine]) -> str:
    # Reading order within a single narrow field, allowing words split by the detector.
    return " ".join(
        line.text for line in sorted(lines, key=lambda line: (line.y, line.x))
    )


def text_rows(lines: list[TextLine]) -> list[list[TextLine]]:
    rows: list[list[TextLine]] = []
    for line in sorted(lines, key=lambda item: item.y):
        if not rows or abs(line.y - rows[-1][0].y) > 0.22:
            rows.append([line])
        else:
            rows[-1].append(line)
    return rows


def region_lines(lines: list[TextLine], box: list[float]) -> list[TextLine]:
    """Keep OCR lines whose normalized coordinates fall inside a region box."""
    x1, y1, x2, y2 = box
    return [line for line in lines if x1 <= line.x <= x2 and y1 <= line.y <= y2]


def match_fields(
    fields: dict[str, list[TextLine]], student: StudentIdentity, template: dict
) -> None:
    thresholds = template["minimum_confidence"]

    def confident(lines: list[TextLine], field: str) -> bool:
        return bool(lines) and all(
            math.isfinite(line.confidence) and thresholds[field] <= line.confidence <= 1
            for line in lines
        )

    school_name = template["school_name"]
    # The address may also be visible inside the school region and share the
    # row, so accept any row that contains a heading line starting with the
    # school name; the heading line's own confidence must clear the floor.
    heading_rows = [
        row
        for row in text_rows(fields["school"])
        if any(normalize_name(line.text).startswith(school_name) for line in row)
    ]
    heading_confidences = [
        max(
            line.confidence
            for line in row
            if normalize_name(line.text).startswith(school_name)
        )
        for row in heading_rows
    ]
    if not heading_confidences or not any(
        confidence >= thresholds["school"] for confidence in heading_confidences
    ):
        raise retake("school_unreadable")
    for field in ("name", "number"):
        lines = fields[field]
        if not confident(lines, field):
            raise retake(f"{field}_unreadable")

    number_text = joined_text(fields["number"]).translate(DASHES)
    # Tolerate OCR noise around the "STUDENT NUMBER" label; the structured
    # pattern below is the source of truth for what was actually read.
    if not re.search(r"\d{2}\s*-\s*\d{5}", number_text):
        raise retake("number_unreadable")
    numbers = {
        normalize_number(match.group())
        for match in re.finditer(r"(?<![\w-])[0-9]{2}\s*-\s*[0-9]{5}(?![\w-])", number_text)
    }
    if len(numbers) != 1:
        raise retake("number_unreadable")
    if student.student_number not in numbers:
        raise unmatched("student_number_mismatch")
    if not student.matches_printed_name(joined_text(fields["name"])):
        raise unmatched("student_name_mismatch")


@dataclass(frozen=True)
class FieldMatch:
    value: str
    confidence: float


def number_labelled(line: TextLine) -> bool:
    text = normalize_name(line.text)
    return "STUDENT" in text and "NUMBER" in text


def read_number(lines: list[TextLine], minimum: float) -> FieldMatch | None:
    """Find the single printed ``NN-NNNNN`` anywhere on the card.

    Lines carrying the "STUDENT NUMBER" label win over the rest of the card so
    that a stray dashed value elsewhere cannot make the read ambiguous.
    """

    def collect(candidates) -> dict[str, float]:
        values: dict[str, float] = {}
        for line in candidates:
            if not math.isfinite(line.confidence):
                continue
            for match in NUMBER_PATTERN.finditer(line.text.translate(DASHES)):
                value = normalize_number(match.group())
                values[value] = max(values.get(value, 0.0), line.confidence)
        return values

    values = collect(line for line in lines if number_labelled(line))
    if not values:
        values = collect(lines)
    if len(values) != 1:
        return None
    value, confidence = next(iter(values.items()))
    if confidence < minimum:
        return None
    return FieldMatch(value, confidence)


def read_name(
    lines: list[TextLine], student: StudentIdentity, minimum: float
) -> FieldMatch | None:
    """Find the printed name anywhere in reading order.

    A sliding token window tolerates the detector splitting a name into two
    lines or merging two words ("MARIASOFIA"). Only the three documented
    orders are accepted and the compared characters must be identical, so this
    is space-placement tolerance, not fuzzy or missing-name matching.
    """
    tokens = [
        (token, line.confidence)
        for line in sorted(lines, key=lambda item: (item.y, item.x))
        if math.isfinite(line.confidence)
        for token in normalize_name(line.text).split()
    ]
    for variant in student.name_variants():
        wanted = variant.split()
        if not wanted:
            continue
        compact = "".join(wanted)
        for size in (len(wanted), len(wanted) + 1, len(wanted) - 1):
            if size < 1:
                continue
            for start in range(len(tokens) - size + 1):
                window = tokens[start : start + size]
                text = " ".join(token for token, _ in window).replace(" ", "")
                confidence = min(score for _, score in window)
                if text == compact and confidence >= minimum:
                    return FieldMatch(variant, confidence)
    return None


def confident_other_name(lines: list[TextLine], template: dict) -> bool:
    """True when a clear, name-shaped line names somebody else.

    Distinguishes "wrong card" from "worn print" without inventing matches.
    """
    school = template["school_name"].replace(" ", "")
    for line in lines:
        if not math.isfinite(line.confidence) or line.confidence < MISMATCH_CONFIDENCE:
            continue
        text = normalize_name(line.text)
        tokens = text.split()
        if len(tokens) < 2 or not all(token.isalpha() for token in tokens):
            continue
        if any(word in text for word in CARD_FURNITURE):
            continue
        if text.replace(" ", "").startswith(school):
            continue
        if NUMBER_PATTERN.search(line.text.translate(DASHES)):
            continue
        return True
    return False


def match_relaxed(
    lines: list[TextLine], student: StudentIdentity, template: dict, metrics: dict
) -> None:
    """Accept a capture when the printed number and name match registration.

    Alignment, colors, and the seal are advisory here; only the identity fields
    are enforced.
    """
    thresholds = template.get("relaxed_minimum_confidence", template["minimum_confidence"])
    number = read_number(lines, thresholds["number"])
    if number is None:
        raise retake("number_unreadable")
    metrics["number_confidence"] = round(number.confidence, 3)
    if number.value != student.student_number:
        raise unmatched("student_number_mismatch")
    name = read_name(lines, student, thresholds["name"])
    if name is None:
        if confident_other_name(lines, template):
            raise unmatched("student_name_mismatch")
        raise retake("name_unreadable")
    metrics["name_confidence"] = round(name.confidence, 3)


class VerificationPipeline:
    def __init__(self, template_path: Path = ROOT / "templates" / "cdm-front-v1.json"):
        self.template = json.loads(template_path.read_text())
        self.matching = self.template.get("matching", {})
        self.relaxed = self.matching.get("mode", "strict") == "relaxed"
        self.artwork = {}
        for name, definition in self.template["artwork"].items():
            image = cv2.imread(str(template_path.parent / definition["file"]))
            if image is None:
                raise ValueError("Missing sanitized template artwork")
            self.artwork[name] = image
        self._reader = None
        self._lock = threading.Lock()

    def _locate_options(self) -> dict:
        if not self.relaxed:
            return {}
        search = self.matching.get("card_search", {})
        return {
            "minimum_score": search.get("minimum_score", 0.28),
            "minimum_area": search.get("minimum_area", 0.12),
            "aspect": tuple(search.get("aspect", (0.42, 0.95))),
            "frame_aspect": tuple(search.get("frame_aspect", (0.40, 1.00))),
            "required": False,
        }

    def _card_evidence(
        self, search: np.ndarray, card: np.ndarray | None, lines: list[TextLine], metrics: dict
    ) -> bool:
        """The crest, or the exact school heading, must be visible."""
        school_name = self.template["school_name"]
        if any(normalize_name(line.text).startswith(school_name) for line in lines):
            metrics["school_heading"] = True
            return True
        metrics["school_heading"] = False
        minimum = self.matching.get("logo_minimum_score", 0.34)
        score = 0.0
        if card is not None:
            score = logo_score(
                card,
                self.artwork["logo"],
                box=self.matching.get("logo_search_box", [0.0, 0.0, 0.36, 0.24]),
                scales=(0.8, 0.95, 1.1, 1.25),
                max_side=200,
            )
        if score < minimum:
            # The warp may have missed the header; look at the raw top-left too.
            score = max(
                score,
                logo_score(
                    search,
                    self.artwork["logo"],
                    box=[0.0, 0.0, 0.55, 0.42],
                    scales=(0.28, 0.38, 0.5, 0.66),
                    max_side=260,
                ),
            )
        metrics["logo_similarity"] = round(score, 3)
        return score >= minimum

    def _relaxed_attempt(
        self,
        lines: list[TextLine],
        search: np.ndarray,
        card: np.ndarray | None,
        student: StudentIdentity,
        metrics: dict,
        deadline,
    ) -> None:
        match_relaxed(lines, student, self.template, metrics)
        if not self._card_evidence(search, card, lines, metrics):
            raise unmatched("template_unmatched")
        deadline()

    def verify(
        self, raw: bytes | bytearray, student: StudentIdentity, metrics: dict | None = None
    ) -> str:
        # Holding only one decoded capture per worker also bounds CPU and memory usage.
        if not self._lock.acquire(blocking=False):
            raise VerificationError("busy", 429, retry_after=5)
        image = card = None
        fields = {}
        metrics = metrics if metrics is not None else {}
        started = time.monotonic()

        def deadline() -> None:
            if time.monotonic() - started > PIPELINE_TIMEOUT_SECONDS:
                raise VerificationError("verification_timeout", 503, retry_after=5)

        try:
            template = self.template
            image = decode_image(raw)
            card = locate_card(
                image,
                template["width"],
                template["height"],
                **self._locate_options(),
            )
            search = card if card is not None else image
            metrics["card_located"] = card is not None
            metrics["sharpness"] = round(
                quality_score(card, template["regions"]["name"]) if card is not None
                else quality_score(image),
                2,
            )
            floor = (
                self.matching.get("minimum_sharpness", 8.0)
                if self.relaxed
                else template["minimum_laplacian_variance"]
            )
            if metrics["sharpness"] < floor:
                raise retake("image_quality")
            if card is not None:
                for check in template["colors"]:
                    region = cv2.cvtColor(crop(card, check["box"]), cv2.COLOR_BGR2HSV)
                    lower, upper = tuple(check["lower"]), tuple(check["upper"])
                    try:
                        ratio = float(np.mean(cv2.inRange(region, lower, upper) > 0))
                    finally:
                        region.fill(0)
                    metrics[check["name"]] = round(ratio, 3)
                    if not self.relaxed and ratio < check["minimum_fraction"]:
                        raise unmatched("template_unmatched")
            if not self.relaxed:
                for name, definition in template["artwork"].items():
                    if definition.get("required", True) is False:
                        continue
                    region = crop(card, template["regions"][name])
                    score = artwork_similarity(region, self.artwork[name])
                    metrics[f"{name}_similarity"] = round(score, 3)
                    if score < definition["minimum_score"]:
                        raise unmatched("template_unmatched")
            deadline()
            if self._reader is None:
                self._reader = OcrReader()
            lines = self._reader.read(search)
            deadline()
            if self.relaxed:
                try:
                    self._relaxed_attempt(lines, search, card, student, metrics, deadline)
                except VerificationError as error:
                    # A poor warp can hide the print or crop the crest; the
                    # unrectified frame may still show them. Identity mismatches
                    # are never retried.
                    retryable = error.outcome == "retake" or error.code == "template_unmatched"
                    if not retryable or search is image:
                        raise
                    lines = self._reader.read(image)
                    metrics["retry_full_frame"] = True
                    self._relaxed_attempt(lines, image, None, student, metrics, deadline)
            else:
                for name in ("school", "name", "number"):
                    fields[name] = region_lines(lines, template["regions"][name])
                    metrics[f"{name}_confidence"] = round(
                        min((line.confidence for line in fields[name]), default=0), 3
                    )
                deadline()
                match_fields(fields, student, template)
            return template["id"]
        finally:
            # No output object, tensor, crop, image path, or OCR text is cached.
            for owned in (image, card):
                if owned is not None:
                    owned.fill(0)
            fields.clear()
            self._lock.release()
