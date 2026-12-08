import io
import json
from types import SimpleNamespace

import cv2
import numpy as np
import pytest
from PIL import Image

from verification.config import ROOT
from verification.errors import VerificationError
from verification.images import color_anchor_candidates, decode_image
from verification.ocr import TextLine
from verification.pipeline import (
    VerificationPipeline,
    artwork_similarity,
    match_fields,
    match_relaxed,
    read_name,
    read_number,
)


@pytest.fixture
def template():
    return json.loads((ROOT / "templates/cdm-front-v1.json").read_text())


@pytest.fixture
def fields():
    return {
        "school": [TextLine("COLEGIO DE MONTALBAN", 0.99, 0.5, 0.3)],
        "name": [TextLine("MARIA SOFIA C. DELA CRUZ", 0.99, 0.5, 0.5)],
        "number": [TextLine("STUDENT NUMBER: 00-00123", 0.99, 0.5, 0.5)],
    }


def test_exact_fields_and_address_line(student, fields, template):
    fields["school"].append(TextLine("ADDRESS TEXT", 0.4, 0.5, 0.9))
    match_fields(fields, student, template)


@pytest.mark.parametrize(
    ("field", "text", "confidence", "code"),
    [
        ("number", "STUDENT NUMBER: 00-00999", 0.99, "student_number_mismatch"),
        ("number", "STUDENT NUMBER: 00-OO123", 0.99, "number_unreadable"),
        ("number", "STUDENT NUMBER: 00-00123 00-00999", 0.99, "number_unreadable"),
        ("number", "STUDENT NUMBER: 00-00123", 0.7, "number_unreadable"),
        ("name", "MARIA SOFIA G DELA CRUZ", 0.99, "student_name_mismatch"),
        ("name", "MARIA SOFIA C DELA CRUZ", 0.7, "name_unreadable"),
        ("name", "MARIA SOFIA C DELA CRUZ", float("nan"), "name_unreadable"),
        ("school", "COLEGIO DE SOMETHING", 0.99, "school_unreadable"),
    ],
)
def test_uncertain_and_mismatched_fields_do_not_verify(
    student, fields, template, field, text, confidence, code
):
    fields[field] = [TextLine(text, confidence, 0.5, 0.5)]
    with pytest.raises(VerificationError) as error:
        match_fields(fields, student, template)
    assert error.value.code == code


def test_rejects_non_image_and_oversized_decompression():
    with pytest.raises(VerificationError, match="unsupported_image"):
        decode_image(b"not a picture")
    with io.BytesIO() as stream, Image.new("1", (5000, 2500)) as image:
        image.save(stream, "PNG")
        with pytest.raises(VerificationError, match="image_too_large"):
            decode_image(stream.getvalue())


def test_accepts_legible_small_captures_and_rejects_only_subminimum_frames():
    # Real 401x590 / 417x651 captures read the printed number and name at
    # 0.95-0.99 confidence, so they must reach the pipeline instead of being
    # rejected as low quality before OCR ever runs.
    with io.BytesIO() as stream, Image.new("RGB", (401, 590), (230, 230, 230)) as image:
        image.save(stream, "PNG")
        decoded = decode_image(stream.getvalue())
        assert decoded.shape == (590, 401, 3)
    with io.BytesIO() as stream, Image.new("RGB", (379, 590), (230, 230, 230)) as image:
        image.save(stream, "PNG")
        with pytest.raises(VerificationError, match="image_quality"):
            decode_image(stream.getvalue())


def test_artwork_cannot_match_blank_patch():
    reference = cv2.imread(str(ROOT / "templates/assets/cdm-logo.png"))
    assert artwork_similarity(np.full((160, 160, 3), 255, np.uint8), reference) == 0


def test_color_anchors_find_card_on_white_background():
    image = np.full((1600, 1100, 3), 245, np.uint8)
    # A white-on-white card with fixed header and program strip, no personal content.
    cv2.rectangle(image, (190, 180), (910, 390), (40, 90, 35), -1)
    cv2.rectangle(image, (190, 891), (910, 981), (20, 220, 230), -1)
    candidates = color_anchor_candidates(image)
    assert candidates
    assert any(np.linalg.norm(points[0] - [190, 180]) < 20 for points in candidates)


def test_pipeline_overwrites_request_arrays_when_quality_fails(student, monkeypatch):
    decoded = np.full((1200, 800, 3), 220, np.uint8)
    card = np.full((1120, 720, 3), 220, np.uint8)
    monkeypatch.setattr("verification.pipeline.decode_image", lambda _: decoded)
    monkeypatch.setattr("verification.pipeline.locate_card", lambda *args, **kwargs: card)
    with pytest.raises(VerificationError, match="image_quality"):
        VerificationPipeline().verify(bytearray(b"image"), student)
    assert not decoded.any()
    assert not card.any()


@pytest.mark.parametrize("outcome", ["success", "timeout", "exception"])
def test_late_pipeline_outcomes_release_arrays_and_worker_lock(
    student, fields, monkeypatch, outcome
):
    decoded = np.full((1200, 800, 3), 220, np.uint8)
    card = np.full((1120, 720, 3), 220, np.uint8)
    clock = [0.0]

    def read(_):
        if outcome == "timeout":
            clock[0] = 19
        if outcome == "exception":
            raise RuntimeError("decoder failure")
        # Full-card detections, sliced per region by the pipeline.
        return [
            TextLine("COLEGIO DE MONTALBAN", 0.99, 0.5, 0.03),
            TextLine("MARIA SOFIA C. DELA CRUZ", 0.99, 0.5, 0.5),
            TextLine("STUDENT NUMBER: 00-00123", 0.99, 0.5, 0.58),
        ]

    monkeypatch.setattr("verification.pipeline.decode_image", lambda _: decoded)
    monkeypatch.setattr("verification.pipeline.locate_card", lambda *args, **kwargs: card)
    monkeypatch.setattr("verification.pipeline.quality_score", lambda *args: 100)
    monkeypatch.setattr("verification.pipeline.artwork_similarity", lambda *args: 1)
    monkeypatch.setattr("verification.pipeline.time.monotonic", lambda: clock[0])
    pipeline = VerificationPipeline()
    pipeline.template["colors"] = []
    pipeline._reader = SimpleNamespace(read=read)
    if outcome == "success":
        assert pipeline.verify(b"image", student) == "cdm-front-v1"
    elif outcome == "timeout":
        with pytest.raises(VerificationError, match="verification_timeout"):
            pipeline.verify(b"image", student)
    else:
        with pytest.raises(RuntimeError):
            pipeline.verify(b"image", student)
    assert not decoded.any()
    assert not card.any()
    assert not pipeline._lock.locked()


def misaligned():
    """A capture whose text sits outside every fixed template region."""
    return [
        TextLine("Colegio de Montalban", 0.88, 0.55, 0.11),
        TextLine("Kasiglah Village, San Jose, Montalban, Rizal 1860", 0.61, 0.5, 0.16),
        TextLine("MARIA SOFIA C. DELA CRUZ", 0.91, 0.44, 0.63),
        TextLine("STUDENT NUMBER: 00-00123", 0.87, 0.47, 0.72),
        TextLine("BACHELOR OF SCIENCE IN INFORMATION TECHNOLOGY", 0.80, 0.5, 0.81),
    ]


def test_relaxed_accepts_misaligned_capture(student, template):
    metrics = {}
    match_relaxed(misaligned(), student, template, metrics)
    assert metrics["name_confidence"] == 0.91
    assert metrics["number_confidence"] == 0.87


def test_relaxed_accepts_name_split_or_merged_by_the_detector(student, template):
    merged = [
        TextLine("MARIASOFIA C. DELA CRUZ", 0.93, 0.5, 0.6),
        TextLine("STUDENT NUMBER: 00-00123", 0.95, 0.5, 0.7),
    ]
    split = [
        TextLine("MARIA SOFIA", 0.93, 0.42, 0.6),
        TextLine("C. DELA CRUZ", 0.92, 0.68, 0.6),
        TextLine("STUDENT NUMBER: 00-00123", 0.95, 0.5, 0.7),
    ]
    assert read_name(merged, student, 0.72) is not None
    assert read_name(split, student, 0.72) is not None
    match_relaxed(merged, student, template, {})


@pytest.mark.parametrize(
    ("lines", "code", "outcome"),
    [
        (
            [TextLine("MARIA SOFIA C. DELA CRUZ", 0.95, 0.5, 0.6)],
            "number_unreadable",
            "retake",
        ),
        (
            [
                TextLine("MARIA SOFIA C. DELA CRUZ", 0.95, 0.5, 0.6),
                TextLine("STUDENT NUMBER: 00-00123", 0.55, 0.5, 0.7),
            ],
            "number_unreadable",
            "retake",
        ),
        (
            [
                TextLine("MARIA SOFIA C. DELA CRUZ", 0.95, 0.5, 0.6),
                TextLine("STUDENT NUMBER: 00-00999", 0.95, 0.5, 0.7),
            ],
            "student_number_mismatch",
            "unmatched",
        ),
        (
            [
                TextLine("JUAN P. DELA CRUZ", 0.95, 0.5, 0.6),
                TextLine("STUDENT NUMBER: 00-00123", 0.95, 0.5, 0.7),
            ],
            "student_name_mismatch",
            "unmatched",
        ),
        (
            [
                TextLine("MARIA SOFIA C. DELA CRUZ", 0.62, 0.5, 0.6),
                TextLine("STUDENT NUMBER: 00-00123", 0.95, 0.5, 0.7),
            ],
            "name_unreadable",
            "retake",
        ),
    ],
)
def test_relaxed_still_refuses_unreadable_or_foreign_cards(
    student, template, lines, code, outcome
):
    with pytest.raises(VerificationError) as error:
        match_relaxed(lines, student, template, {})
    assert (error.value.code, error.value.outcome) == (code, outcome)


def test_relaxed_never_infers_a_missing_name_part(student, template):
    partial = [
        TextLine("MARIA SOFIA DELA CRUZ", 0.97, 0.5, 0.6),
        TextLine("STUDENT NUMBER: 00-00123", 0.97, 0.5, 0.7),
    ]
    assert read_name(partial, student, 0.72) is None


def test_relaxed_reads_the_labelled_number_when_others_are_visible(student):
    lines = [
        TextLine("STUDENT NUMBER: 00-00123", 0.93, 0.5, 0.7),
        TextLine("VALID UNTIL 12-2030", 0.90, 0.5, 0.9),
    ]
    match = read_number(lines, 0.72)
    assert match is not None and match.value == "00-00123"


def test_relaxed_ignores_card_furniture_when_reporting_a_name_mismatch(student, template):
    furniture = [
        TextLine("BACHELOR OF SCIENCE IN COMPUTER ENGINEERING", 0.96, 0.5, 0.8),
        TextLine("STUDENT'S SIGNATURE", 0.96, 0.5, 0.9),
        TextLine("STUDENT NUMBER: 00-00123", 0.95, 0.5, 0.7),
    ]
    with pytest.raises(VerificationError) as error:
        match_relaxed(furniture, student, template, {})
    assert error.value.code == "name_unreadable"


def relaxed_pipeline(monkeypatch, lines_for, logo=0.0, card=None):
    """Build a pipeline with synthetic OCR and no real geometry work."""
    decoded = np.full((1200, 800, 3), 210, np.uint8)
    monkeypatch.setattr("verification.pipeline.decode_image", lambda _: decoded)
    monkeypatch.setattr("verification.pipeline.locate_card", lambda *args, **kwargs: card)
    monkeypatch.setattr("verification.pipeline.quality_score", lambda *args: 120)
    monkeypatch.setattr("verification.pipeline.logo_score", lambda *args, **kwargs: logo)
    pipeline = VerificationPipeline()
    calls = []

    def read(_):
        calls.append(1)
        return lines_for[min(len(calls), len(lines_for)) - 1]

    pipeline._reader = SimpleNamespace(read=read)
    return pipeline


def test_relaxed_pipeline_accepts_unrectified_frame_with_heading(student, monkeypatch):
    pipeline = relaxed_pipeline(monkeypatch, [misaligned()])
    metrics = {}
    assert pipeline.verify(b"image", student, metrics) == "cdm-front-v1"
    assert metrics["card_located"] is False
    assert metrics["school_heading"] is True


def test_relaxed_pipeline_accepts_crest_when_heading_is_unreadable(student, monkeypatch):
    lines = [
        TextLine("COLEGIO UE MONTALBAN", 0.71, 0.55, 0.11),
        TextLine("MARIA SOFIA C. DELA CRUZ", 0.93, 0.5, 0.63),
        TextLine("STUDENT NUMBER: 00-00123", 0.92, 0.5, 0.72),
    ]
    pipeline = relaxed_pipeline(monkeypatch, [lines], logo=0.61)
    assert pipeline.verify(b"image", student) == "cdm-front-v1"


def test_relaxed_pipeline_rejects_when_neither_crest_nor_heading_is_visible(
    student, monkeypatch
):
    lines = [
        TextLine("MARIA SOFIA C. DELA CRUZ", 0.93, 0.5, 0.63),
        TextLine("STUDENT NUMBER: 00-00123", 0.92, 0.5, 0.72),
    ]
    pipeline = relaxed_pipeline(monkeypatch, [lines], logo=0.05)
    with pytest.raises(VerificationError) as error:
        pipeline.verify(b"image", student)
    assert (error.value.code, error.value.outcome) == ("template_unmatched", "unmatched")


def test_relaxed_pipeline_retries_the_full_frame_after_a_bad_warp(student, monkeypatch):
    card = np.full((1120, 720, 3), 210, np.uint8)
    unreadable = [TextLine("blurred", 0.44, 0.5, 0.5)]
    pipeline = relaxed_pipeline(monkeypatch, [unreadable, misaligned()], card=card)
    metrics = {}
    assert pipeline.verify(b"image", student, metrics) == "cdm-front-v1"
    assert metrics["retry_full_frame"] is True
    assert not card.any()


def test_relaxed_pipeline_retries_a_warp_that_cropped_the_crest(student, monkeypatch):
    card = np.full((1120, 720, 3), 210, np.uint8)
    no_heading = [
        TextLine("MARIA SOFIA C. DELA CRUZ", 0.95, 0.5, 0.63),
        TextLine("STUDENT NUMBER: 00-00123", 0.95, 0.5, 0.72),
    ]
    pipeline = relaxed_pipeline(monkeypatch, [no_heading], logo=0.05, card=card)
    # The first pass finds the fields but no crest; the retry sees the crest.
    scores = iter([0.05, 0.05, 0.62])
    monkeypatch.setattr("verification.pipeline.logo_score", lambda *a, **k: next(scores))
    metrics = {}
    assert pipeline.verify(b"image", student, metrics) == "cdm-front-v1"
    assert metrics["retry_full_frame"] is True


def test_relaxed_pipeline_never_retries_an_identity_mismatch(student, monkeypatch):
    card = np.full((1120, 720, 3), 210, np.uint8)
    foreign = [
        TextLine("COLEGIO DE MONTALBAN", 0.95, 0.5, 0.11),
        TextLine("MARIA SOFIA C. DELA CRUZ", 0.95, 0.5, 0.63),
        TextLine("STUDENT NUMBER: 00-00999", 0.95, 0.5, 0.72),
    ]
    pipeline = relaxed_pipeline(monkeypatch, [foreign, misaligned()], card=card)
    with pytest.raises(VerificationError) as error:
        pipeline.verify(b"image", student)
    assert error.value.code == "student_number_mismatch"


def test_relaxed_pipeline_releases_arrays_and_lock(student, monkeypatch):
    decoded = np.full((1200, 800, 3), 210, np.uint8)
    pipeline = relaxed_pipeline(monkeypatch, [misaligned()])
    monkeypatch.setattr("verification.pipeline.decode_image", lambda _: decoded)
    assert pipeline.verify(b"image", student) == "cdm-front-v1"
    assert not decoded.any()
    assert not pipeline._lock.locked()
