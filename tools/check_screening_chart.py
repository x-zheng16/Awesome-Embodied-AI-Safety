import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
FILES = ("screening-history.svg", "screening-history-dark.svg")
SVG = {"s": "http://www.w3.org/2000/svg"}


def generate(stats: Path, out: Path) -> None:
    subprocess.run(
        [
            sys.executable,
            str(ROOT / "tools/gen_screening_chart.py"),
            "--stats",
            str(stats),
            "--out-dir",
            str(out),
        ],
        check=True,
    )


def deterministic(tmp: Path) -> None:
    stats = ROOT / "docs/screening_stats.json"
    generate(stats, tmp / "first")
    generate(stats, tmp / "second")
    total = json.loads(stats.read_text(encoding="utf-8"))["totals"]["harvest"]
    for name in FILES:
        first = tmp / "first" / name
        generated = first.read_bytes()
        assert generated == (tmp / "second" / name).read_bytes(), name
        assert generated == (ROOT / "assets" / name).read_bytes(), f"Regenerate {name}"
        assert (
            ET.parse(first).findall(".//s:text", SVG)[-1].text
            == f"{total:,} papers screened"
        ), name


def luminance(hex_color: str) -> float:
    channels = (n / 255 for n in bytes.fromhex(hex_color[1:]))
    return sum(
        weight * (c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
        for weight, c in zip((0.2126, 0.7152, 0.0722), channels, strict=True)
    )


def missing_day(tmp: Path) -> None:
    stats = tmp / "stats.json"
    stats.write_text(
        json.dumps(
            {
                "span": {"from": "2026-06-27", "to": "2026-06-30"},
                "totals": {"harvest": 7},
                "daily": [
                    {"date": "2026-06-27", "harvest": 2},
                    {"date": "2026-06-29", "harvest": 0},
                    {"date": "2026-06-30", "harvest": 5},
                ],
            }
        ),
        encoding="utf-8",
    )
    generate(stats, tmp)
    for name in FILES:
        svg = ET.parse(tmp / name)
        sat, sun, mon, tue = svg.findall(".//s:g[@id='calendar']//s:rect", SVG)
        assert sun.attrib["fill"] == mon.attrib["fill"] != sat.attrib["fill"], name
        assert sun.attrib["fill"] != tue.attrib["fill"], name
        if name.endswith("-dark.svg"):
            low = luminance(sat.attrib["fill"])
            surface = svg.findall("s:rect", SVG)[0].attrib["fill"]
            background = max(luminance(sun.attrib["fill"]), luminance(surface))
            ratio = (low + 0.05) / (background + 0.05)
            assert ratio >= 2, (
                f"Low-count dark cell contrast {ratio:.2f}:1, expected at least 2:1"
            )
        assert float(sat.attrib["x"]) < float(sun.attrib["x"]), name
        assert sun.attrib["x"] == mon.attrib["x"], name
        assert (
            float(sun.attrib["y"]) < float(mon.attrib["y"]) < float(sat.attrib["y"])
        ), name
        line = svg.find(".//s:g[@id='cumulative']/s:polyline", SVG)
        assert line is not None, name
        _, ys = zip(
            *(map(float, pair.split(",")) for pair in line.attrib["points"].split())
        )
        assert len(ys) == 4 and ys[0] == ys[1] == ys[2] > ys[3], name


if __name__ == "__main__":
    scenarios = {
        "screening.deterministic": deterministic,
        "screening.missing_day": missing_day,
    }
    for scenario in sys.argv[1:] or scenarios:
        with TemporaryDirectory() as scratch:
            scenarios[scenario](Path(scratch))
        print(f"submit-scenario: {scenario}")
