"""Offline probe for real capture images (calibration aid, never production).

Runs the packaged OCR and the real relaxed-matching helpers over a folder of
photos so thresholds can be tuned against measured behaviour instead of guesses.
Nothing is trained or written to disk. By default, output shows whether fields
were read, not their values. Use --text only for private, authorized local
debugging: it can show identifiers. Do not save or share that output.

Usage (from id-verification/):

    .venv\\Scripts\\python.exe tools\\ocr_probe.py docs\\For-ocr

    # full end-to-end decision with a synthetic card and identity
    .venv\\Scripts\\python.exe tools\\ocr_probe.py .\\synthetic-front.jpg `
        --first "Maria Sofia" --middle C --last "Dela Cruz" --number 00-00123
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from verification.errors import VerificationError  # noqa: E402
from verification.identity import StudentIdentity, normalize_name  # noqa: E402
from verification.images import decode_image, locate_card, logo_score, quality_score  # noqa: E402
from verification.ocr import OcrReader  # noqa: E402
from verification.pipeline import (  # noqa: E402
    VerificationPipeline,
    read_name,
    read_number,
)

TEMPLATE_PATH = ROOT / "templates" / "cdm-front-v1.json"


def header(text: str) -> None:
    print(f"\n{text}")
    print("-" * len(text))


def card_evidence(
    template: dict, artwork: dict, search: np.ndarray, card: np.ndarray | None, lines
) -> tuple[bool, float, bool]:
    """Mirror VerificationPipeline._card_evidence for reporting only."""
    matching = template.get("matching", {})
    heading = any(normalize_name(line.text).startswith(template["school_name"]) for line in lines)
    minimum = matching.get("logo_minimum_score", 0.34)
    score = 0.0
    if card is not None:
        score = logo_score(
            card,
            artwork["logo"],
            box=matching.get("logo_search_box", [0.0, 0.0, 0.36, 0.24]),
            scales=(0.8, 0.95, 1.1, 1.25),
            max_side=200,
        )
    if score < minimum:
        score = max(
            score,
            logo_score(
                search,
                artwork["logo"],
                box=[0.0, 0.0, 0.55, 0.42],
                scales=(0.28, 0.38, 0.5, 0.66),
                max_side=260,
            ),
        )
    return heading, round(score, 3), (heading or score >= minimum)


def probe_file(
    path: Path,
    template: dict,
    artwork: dict,
    reader: OcrReader,
    identity: StudentIdentity | None,
    show_text: bool,
) -> dict:
    raw = path.read_bytes()
    try:
        image = decode_image(raw)
    except VerificationError as error:
        return {"file": path.name, "error": f"{error.outcome}:{error.code}"}
    try:
        card = locate_card(
            image,
            template["width"],
            template["height"],
            minimum_score=template["matching"]["card_search"]["minimum_score"],
            minimum_area=template["matching"]["card_search"]["minimum_area"],
            aspect=tuple(template["matching"]["card_search"]["aspect"]),
            frame_aspect=tuple(template["matching"]["card_search"]["frame_aspect"]),
            required=False,
        )
        search = card if card is not None else image
        frame = f"{image.shape[1]}x{image.shape[0]}"
        warp = f"{card.shape[1]}x{card.shape[0]}" if card is not None else "-"
        sharpness = round(
            quality_score(card, template["regions"]["name"])
            if card is not None
            else quality_score(image),
            2,
        )
        lines = reader.read(search)
        heading, logo, evidence = card_evidence(template, artwork, search, card, lines)

        thresholds = template["relaxed_minimum_confidence"]
        number = read_number(lines, thresholds["number"])
        name = read_name(lines, identity, thresholds["name"]) if identity else None

        result = {
            "file": path.name,
            "frame": frame,
            "warp": warp,
            "card": "yes" if card is not None else "NO",
            "sharpness": sharpness,
            "lines": len(lines),
            "heading": heading,
            "logo": logo,
            "evidence": evidence,
            "number": number.value if number else None,
            "number_conf": round(number.confidence, 3) if number else None,
            "name_match": name.value if name else None,
            "name_conf": round(name.confidence, 3) if name else None,
        }
        if identity is not None:
            result["verdict"] = verdict(result, identity, template)
        if show_text:
            result["text"] = [(round(line.confidence, 3), line.text) for line in lines]
        return result
    finally:
        image.fill(0)
        if card is not None:
            card.fill(0)


def verdict(row: dict, identity: StudentIdentity, template: dict) -> str:
    if row["sharpness"] < template["matching"]["minimum_sharpness"]:
        return "retake:image_quality"
    if row["number"] is None:
        return "retake:number_unreadable"
    if row["number"] != identity.student_number:
        return "unmatched:student_number_mismatch"
    if row["name_match"] is None:
        return "retake/unmatched:name_not_read"
    if not row["evidence"]:
        return "unmatched:template_unmatched"
    return "verified"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", type=Path, help="image file or directory")
    parser.add_argument("--text", action="store_true", help="print potentially sensitive OCR text")
    parser.add_argument("--first")
    parser.add_argument("--middle", default="")
    parser.add_argument("--last")
    parser.add_argument("--suffix", default="")
    parser.add_argument("--number")
    args = parser.parse_args()

    template = json.loads(TEMPLATE_PATH.read_text())
    artwork = {
        name: cv2.imread(str(TEMPLATE_PATH.parent / definition["file"]))
        for name, definition in template["artwork"].items()
    }
    missing = [name for name, image in artwork.items() if image is None]
    if missing:
        print(f"missing template artwork: {missing}", file=sys.stderr)
        return 2

    identity = None
    if args.first and args.last and args.number:
        identity = StudentIdentity.from_dict(
            {
                "studentNumber": args.number,
                "firstName": args.first,
                "middleInitial": args.middle,
                "lastName": args.last,
                "suffix": args.suffix,
            }
        )

    paths = (
        sorted(
            p
            for p in args.target.iterdir()
            if p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}
        )
        if args.target.is_dir()
        else [args.target]
    )
    if not paths:
        print("no images found", file=sys.stderr)
        return 2

    print(f"template {template['id']}  mode={template['matching']['mode']}")
    print(f"images   {len(paths)}  in {args.target}")

    reader = OcrReader()
    rows = []
    header("per-image")
    for path in paths:
        row = probe_file(path, template, artwork, reader, identity, args.text)
        rows.append(row)
        if "error" in row:
            print(f"{row['file']:<10} decode failed: {row['error']}")
            continue
        number_display = (row["number"] if args.text else "read") if row["number"] else "-"
        print(
            f"{row['file']:<10} frame={row['frame']:<9} card={row['card']:<3} "
            f"sharp={row['sharpness']:<7} "
            f"lines={row['lines']:<3} head={'Y' if row['heading'] else 'n'} "
            f"logo={row['logo']:<5} name={row['name_conf'] or '-'} "
            f"num={number_display}"
            f"{'' if row['number_conf'] is None else '(' + str(row['number_conf']) + ')'}"
            f"{'' if 'verdict' not in row else '  -> ' + row['verdict']}"
        )
        if args.text:
            for confidence, text in row["text"]:
                print(f"      {confidence:<5} {text}")

    header("summary")
    ok = [r for r in rows if "error" not in r]
    for row in rows:
        if "error" in row:
            print(f"undecodable     {row['file']}  {row['error']}")
    print(f"decodable       {len(ok)}/{len(rows)}")
    print(f"card located    {sum(r['card'] == 'yes' for r in ok)}/{len(ok)}")
    print(f"number read     {sum(r['number'] is not None for r in ok)}/{len(ok)}")
    print(
        "heading read    "
        f"{sum(r['heading'] for r in ok)}/{len(ok)}  "
        f"logo>=min {sum(r['logo'] >= template['matching']['logo_minimum_score'] for r in ok)}"
    )
    print(f"evidence ok     {sum(r['evidence'] for r in ok)}/{len(ok)}")
    if identity is not None:
        tally: dict[str, int] = {}
        for row in ok:
            tally[row["verdict"]] = tally.get(row["verdict"], 0) + 1
        for key in sorted(tally):
            print(f"verdict {key:<34} {tally[key]}")

    # The same folder through the genuine pipeline, so the probe cannot drift
    # from the production decision path.
    if identity is not None:
        header("end-to-end VerificationPipeline.verify()")
        pipeline = VerificationPipeline()
        for path in paths:
            metrics: dict = {}
            try:
                template_id = pipeline.verify(path.read_bytes(), identity, metrics)
                outcome = f"verified ({template_id})"
            except VerificationError as error:
                outcome = f"{error.outcome}:{error.code}"
            print(f"{path.name:<10} {outcome:<34} {metrics}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
