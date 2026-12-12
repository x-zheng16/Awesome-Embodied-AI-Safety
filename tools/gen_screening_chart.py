import argparse
import json
import math
from dataclasses import dataclass
from datetime import date, timedelta
from itertools import accumulate
from pathlib import Path
from xml.etree import ElementTree as ET

WIDTH = 800
INSET = 16
PLOT_WIDTH = WIDTH - 2 * INSET
MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
]


@dataclass(frozen=True)
class Theme:
    surface: str
    text: str
    muted: str
    grid: str
    series: str
    ramp: tuple[str, str, str, str, str]


THEMES = {
    "screening-history.svg": Theme(
        "#f6f5f1",
        "#252627",
        "#565d67",
        "#85817a",
        "#1e4efc",
        ("#e6e4df", "#8bace3", "#6189cb", "#3764ab", "#193d79"),
    ),
    "screening-history-dark.svg": Theme(
        "#1e1f22",
        "#e8e9eb",
        "#aaadb5",
        "#41444b",
        "#2378df",
        ("#25262a", "#285891", "#376cb3", "#4886d7", "#83b7fd"),
    ),
}


def node(parent: ET.Element, tag: str, **attrs: str | float) -> ET.Element:
    return ET.SubElement(
        parent,
        tag,
        {
            k.replace("_", "-"): f"{v:.3f}" if isinstance(v, float) else str(v)
            for k, v in attrs.items()
        },
    )


def text(
    parent: ET.Element, label: str, x: float, y: float, **attrs: str | int
) -> None:
    node(parent, "text", x=x, y=y, **attrs).text = label


def cutoffs(counts: list[int]) -> list[float]:
    ordered = sorted(n for n in counts if n > 0)
    cuts = []
    for percentile in (0.5, 0.8, 0.95) if ordered else ():
        i = (len(ordered) - 1) * percentile
        low, high = ordered[math.floor(i)], ordered[math.ceil(i)]
        cuts.append(low + (high - low) * (i % 1))
    return cuts


def month(day: date, year: bool = False) -> str:
    label = MONTHS[day.month - 1]
    return f"{label} {day.year}" if year else label


def draw_calendar(
    chart: ET.Element, dates: list[date], counts: list[int], theme: Theme
) -> float:
    left, top = 34, 22
    offset = (dates[0].weekday() + 1) % 7
    columns = math.ceil((len(dates) + offset) / 7)
    columns_per_row = min(columns, (PLOT_WIDTH - left - 3) // 11)
    pitch = min(30, (PLOT_WIDTH - left - 3) / columns_per_row)
    size = pitch * 11 / 15
    row_height = top + 7 * pitch + 3
    group = node(chart, "g", id="calendar", transform="translate(0 32)")
    thresholds = cutoffs(counts)
    multi_year = dates[0].year != dates[-1].year
    days_per_row = columns_per_row * 7
    previous_panel = -1
    label_end = 0.0
    row = group
    for i, (day, count) in enumerate(zip(dates, counts, strict=True)):
        panel, slot = divmod(i + offset, days_per_row)
        col, weekday = divmod(slot, 7)
        first = panel != previous_panel
        if first:
            row = node(group, "g", transform=f"translate(0 {panel * row_height:.3f})")
            for index, label in ((0, "Sun"), (2, "Tue"), (4, "Thu")):
                text(row, label, 0, top + index * pitch + size / 2 + 4)
            label_end = 0
            previous_panel = panel
        x, y = left + col * pitch, top + weekday * pitch
        step = 1 + sum(count >= limit for limit in thresholds) if count else 0
        cell = node(
            row,
            "rect",
            x=x,
            y=y,
            width=size,
            height=size,
            rx=size * 2 / 11,
            fill=theme.ramp[step],
            stroke=theme.surface,
            stroke_width=0.5,
            stroke_opacity=0.18,
        )
        node(cell, "title").text = f"{day}: {count:,} screened"
        if (first or day.day == 1) and x >= label_end + 8:
            label = month(day, multi_year and (first or day.month == 1))
            text(row, label, x, 12)
            label_end = x + 6 * len(label)

    legend_y = 32 + math.ceil(columns / columns_per_row) * row_height + 5
    legend = node(chart, "g", transform=f"translate({PLOT_WIDTH - 130} {legend_y:.3f})")
    text(legend, "Less", 0, 10)
    for i, fill in enumerate(theme.ramp[1:]):
        node(legend, "rect", x=30 + 16 * i, y=0, width=11, height=11, rx=2, fill=fill)
    text(legend, "More", 97, 10)
    return legend_y + 36


def nice_step(total: int) -> int:
    raw = max(1, total / 4)
    scale = 10 ** math.floor(math.log10(raw))
    return next(
        math.ceil(multiplier * scale)
        for multiplier in (1, 2, 2.5, 5, 10)
        if multiplier * scale >= raw
    )


def axis_count(value: int) -> str:
    for scale, suffix in ((1_000_000, "M"), (1_000, "k")):
        if value >= scale:
            return f"{value / scale:g}{suffix}"
    return str(value)


def draw_date_ticks(group: ET.Element, dates: list[date], xs: list[float]) -> None:
    multi_year = dates[0].year != dates[-1].year
    first = f"{month(dates[0])} {dates[0].day}"
    last = f"{month(dates[-1])} {dates[-1].day} {dates[-1].year}"
    if len(dates) == 1:
        text(group, last, xs[0], 257, text_anchor="middle")
        return
    if multi_year:
        first += f" {dates[0].year}"
    text(group, first, xs[0], 257)
    text(group, last, xs[-1], 257, text_anchor="end")
    previous_end = xs[0] + 6 * len(first)
    last_start = xs[-1] - 6 * len(last)
    for day, x in zip(dates[1:-1], xs[1:-1], strict=True):
        if day.day == 1:
            label = month(day, multi_year and day.month == 1)
            half = 3 * len(label)
            if x - half >= previous_end + 12 and x + half <= last_start - 12:
                text(group, label, x, 257, text_anchor="middle")
                previous_end = x + half


def draw_cumulative(
    chart: ET.Element, dates: list[date], points: list[int], theme: Theme, top: float
) -> None:
    height, left, right = 260, 44, PLOT_WIDTH - 40
    plot_top, base = 8, height - 26
    step = nice_step(points[-1])
    ceiling = max(step, math.ceil(points[-1] / step) * step)
    band = (right - left) / len(dates)
    xs = [left + (i + 0.5) * band for i in range(len(dates))]

    def y(value: int) -> float:
        return base - value / ceiling * (base - plot_top)

    group = node(chart, "g", id="cumulative", transform=f"translate(0 {top:.3f})")
    node(
        group,
        "line",
        x1=left,
        x2=right,
        y1=base + 0.5,
        y2=base + 0.5,
        stroke=theme.grid,
    )
    for count in range(0, ceiling + 1, step):
        text(group, axis_count(count), left - 6, y(count) + 4, text_anchor="end")
    if len(points) == 1:
        node(group, "circle", cx=xs[0], cy=y(points[0]), r=4, fill=theme.series)
    else:
        coords = " ".join(
            f"{x:.3f},{y(n):.3f}" for x, n in zip(xs, points, strict=True)
        )
        node(
            group,
            "polyline",
            points=coords,
            fill="none",
            stroke=theme.series,
            stroke_width=2,
            stroke_linecap="round",
            stroke_linejoin="round",
        )
    draw_date_ticks(group, dates, xs)


def render(dates: list[date], counts: list[int], theme: Theme) -> str:
    points = list(accumulate(counts))
    svg = ET.Element(
        "svg",
        {
            "xmlns": "http://www.w3.org/2000/svg",
            "width": str(WIDTH),
            "role": "img",
            "aria-labelledby": "title description",
        },
    )
    node(svg, "title", id="title").text = "Live Screening history"
    node(svg, "desc", id="description").text = (
        f"{points[-1]:,} papers screened from {dates[0]} to {dates[-1]}. "
        "The calendar shows daily counts, with unrecorded days shown as zero. "
        "The line shows the running total."
    )
    node(svg, "rect", width="100%", height="100%", rx=8, fill=theme.surface)
    chart = node(
        svg,
        "g",
        transform=f"translate({INSET} 0)",
        fill=theme.muted,
        font_size=11,
        font_family="system-ui, sans-serif",
        style="font-variant-numeric:tabular-nums",
    )
    text(
        chart, "Daily screening", 0, 22, font_size=14, font_weight=600, fill=theme.text
    )
    cumulative_title = draw_calendar(chart, dates, counts, theme)
    text(
        chart,
        "Cumulative screening",
        0,
        cumulative_title,
        font_size=14,
        font_weight=600,
        fill=theme.text,
    )
    cumulative_top = cumulative_title + 8
    draw_cumulative(chart, dates, points, theme, cumulative_top)
    caption = cumulative_top + 282
    text(chart, f"{points[-1]:,} papers screened", 0, caption)
    height = math.ceil(caption + 15)
    svg.set("height", str(height))
    svg.set("viewBox", f"0 0 {WIDTH} {height}")
    ET.indent(svg, space="  ")
    return ET.tostring(svg, encoding="unicode") + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Draw the daily and cumulative screening history as SVG."
    )
    parser.add_argument("--stats", required=True, type=Path)
    parser.add_argument("--out-dir", required=True, type=Path)
    args = parser.parse_args()
    stats = json.loads(args.stats.read_text(encoding="utf-8"))
    by_date = {
        date.fromisoformat(row["date"]): row["harvest"] for row in stats["daily"]
    }
    first, last = min(by_date), max(by_date)
    dates = [first + timedelta(days=i) for i in range((last - first).days + 1)]
    counts = [by_date.get(day, 0) for day in dates]
    args.out_dir.mkdir(parents=True, exist_ok=True)
    for filename, theme in THEMES.items():
        (args.out_dir / filename).write_text(
            render(dates, counts, theme), encoding="utf-8", newline="\n"
        )


if __name__ == "__main__":
    main()
