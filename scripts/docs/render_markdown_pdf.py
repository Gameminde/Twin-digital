from __future__ import annotations

import html
import sys
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    PageBreak,
    Paragraph,
    Preformatted,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


def register_fonts() -> tuple[str, str]:
    fonts = Path("C:/Windows/Fonts")
    regular = fonts / "arial.ttf"
    bold = fonts / "arialbd.ttf"
    if regular.exists() and bold.exists():
        pdfmetrics.registerFont(TTFont("DocRegular", str(regular)))
        pdfmetrics.registerFont(TTFont("DocBold", str(bold)))
        return "DocRegular", "DocBold"
    return "Helvetica", "Helvetica-Bold"


REGULAR_FONT, BOLD_FONT = register_fonts()


def styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "title": ParagraphStyle(
            "Title",
            parent=base["Title"],
            fontName=BOLD_FONT,
            fontSize=24,
            leading=29,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#0B1F33"),
            spaceAfter=14,
        ),
        "subtitle": ParagraphStyle(
            "Subtitle",
            parent=base["Title"],
            fontName=REGULAR_FONT,
            fontSize=15,
            leading=20,
            alignment=TA_CENTER,
            textColor=colors.HexColor("#2B425A"),
            spaceAfter=18,
        ),
        "h2": ParagraphStyle(
            "Heading2",
            parent=base["Heading2"],
            fontName=BOLD_FONT,
            fontSize=15,
            leading=19,
            textColor=colors.HexColor("#0B1F33"),
            spaceBefore=10,
            spaceAfter=7,
            keepWithNext=True,
        ),
        "h3": ParagraphStyle(
            "Heading3",
            parent=base["Heading3"],
            fontName=BOLD_FONT,
            fontSize=11.5,
            leading=15,
            textColor=colors.HexColor("#1F5FB0"),
            spaceBefore=7,
            spaceAfter=4,
            keepWithNext=True,
        ),
        "body": ParagraphStyle(
            "Body",
            parent=base["BodyText"],
            fontName=REGULAR_FONT,
            fontSize=9.2,
            leading=12.8,
            textColor=colors.HexColor("#17212B"),
            alignment=TA_LEFT,
            spaceAfter=5,
        ),
        "bullet": ParagraphStyle(
            "Bullet",
            parent=base["BodyText"],
            fontName=REGULAR_FONT,
            fontSize=9.2,
            leading=12.6,
            leftIndent=14,
            firstLineIndent=-9,
            textColor=colors.HexColor("#17212B"),
            spaceAfter=3.5,
        ),
        "code": ParagraphStyle(
            "Code",
            parent=base["Code"],
            fontName="Courier",
            fontSize=8.3,
            leading=10.5,
            leftIndent=8,
            rightIndent=8,
            backColor=colors.HexColor("#EEF3F8"),
            borderColor=colors.HexColor("#CBD8E6"),
            borderWidth=0.5,
            borderPadding=5,
            spaceBefore=4,
            spaceAfter=7,
        ),
        "table": ParagraphStyle(
            "Table",
            parent=base["BodyText"],
            fontName=REGULAR_FONT,
            fontSize=7.6,
            leading=9.5,
            textColor=colors.HexColor("#17212B"),
        ),
        "table_header": ParagraphStyle(
            "TableHeader",
            parent=base["BodyText"],
            fontName=BOLD_FONT,
            fontSize=7.7,
            leading=9.7,
            textColor=colors.white,
        ),
    }


def inline_markup(text: str) -> str:
    escaped = html.escape(text)
    while "`" in escaped:
      first = escaped.find("`")
      second = escaped.find("`", first + 1)
      if second == -1:
          break
      escaped = (
          escaped[:first]
          + '<font name="Courier">'
          + escaped[first + 1 : second]
          + "</font>"
          + escaped[second + 1 :]
      )
    return escaped


def flush_paragraph(lines: list[str], story: list, doc_styles: dict[str, ParagraphStyle]) -> None:
    if not lines:
        return
    text = " ".join(line.strip() for line in lines).strip()
    if text:
        story.append(Paragraph(inline_markup(text), doc_styles["body"]))
    lines.clear()


def parse_table(lines: list[str], width: float, doc_styles: dict[str, ParagraphStyle]) -> Table:
    rows: list[list[str]] = []
    for line in lines:
        stripped = line.strip()
        if set(stripped.replace("|", "").replace("-", "").replace(":", "").strip()) == set():
            continue
        cells = [cell.strip() for cell in stripped.strip("|").split("|")]
        rows.append(cells)
    if not rows:
        return Table([[""]], colWidths=[width])
    cols = max(len(row) for row in rows)
    normalized = [row + [""] * (cols - len(row)) for row in rows]
    data = []
    for row_index, row in enumerate(normalized):
        style_name = "table_header" if row_index == 0 else "table"
        data.append([Paragraph(inline_markup(cell), doc_styles[style_name]) for cell in row])
    table = Table(data, colWidths=[width / cols] * cols, hAlign="LEFT", repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1F5FB0")),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD8E6")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#F8FBFE")),
            ]
        )
    )
    return table


def build_story(markdown: str, doc_width: float) -> list:
    doc_styles = styles()
    story: list = []
    paragraph_lines: list[str] = []
    table_lines: list[str] = []
    code_lines: list[str] = []
    in_code = False

    def flush_table() -> None:
        nonlocal table_lines
        if table_lines:
            story.append(parse_table(table_lines, doc_width, doc_styles))
            story.append(Spacer(1, 7))
            table_lines = []

    for raw_line in markdown.splitlines():
        line = raw_line.rstrip()

        if line.startswith("```"):
            if in_code:
                story.append(Preformatted("\n".join(code_lines), doc_styles["code"]))
                code_lines = []
                in_code = False
            else:
                flush_paragraph(paragraph_lines, story, doc_styles)
                flush_table()
                in_code = True
            continue

        if in_code:
            code_lines.append(line)
            continue

        if line.strip() == "---":
            flush_paragraph(paragraph_lines, story, doc_styles)
            flush_table()
            story.append(PageBreak())
            continue

        if line.startswith("|"):
            flush_paragraph(paragraph_lines, story, doc_styles)
            table_lines.append(line)
            continue

        flush_table()

        stripped = line.strip()
        if not stripped:
            flush_paragraph(paragraph_lines, story, doc_styles)
            continue

        if stripped.startswith("# "):
            flush_paragraph(paragraph_lines, story, doc_styles)
            story.append(Spacer(1, 5))
            story.append(Paragraph(inline_markup(stripped[2:].strip()), doc_styles["title"]))
        elif stripped.startswith("## "):
            flush_paragraph(paragraph_lines, story, doc_styles)
            story.append(Paragraph(inline_markup(stripped[3:].strip()), doc_styles["h2"]))
        elif stripped.startswith("### "):
            flush_paragraph(paragraph_lines, story, doc_styles)
            story.append(Paragraph(inline_markup(stripped[4:].strip()), doc_styles["h3"]))
        elif stripped.startswith("- "):
            flush_paragraph(paragraph_lines, story, doc_styles)
            story.append(Paragraph("- " + inline_markup(stripped[2:].strip()), doc_styles["bullet"]))
        elif stripped[:3].count(".") == 1 and stripped.split(".", 1)[0].isdigit():
            flush_paragraph(paragraph_lines, story, doc_styles)
            story.append(Paragraph(inline_markup(stripped), doc_styles["body"]))
        else:
            paragraph_lines.append(stripped)

    flush_paragraph(paragraph_lines, story, doc_styles)
    flush_table()
    if in_code and code_lines:
        story.append(Preformatted("\n".join(code_lines), doc_styles["code"]))
    return story


def draw_page(canvas, doc) -> None:
    canvas.saveState()
    width, height = A4
    canvas.setFillColor(colors.HexColor("#0B1F33"))
    canvas.rect(0, height - 0.42 * cm, width, 0.42 * cm, fill=1, stroke=0)
    canvas.setFont(BOLD_FONT, 8)
    canvas.setFillColor(colors.white)
    canvas.drawString(1.45 * cm, height - 0.29 * cm, "SBG Ops Dashboard - Guide de presentation enrichi")
    canvas.setFont(REGULAR_FONT, 8)
    canvas.setFillColor(colors.HexColor("#5C6F82"))
    canvas.drawString(1.45 * cm, 0.55 * cm, "Document genere localement - validation logicielle 2026-08-24")
    canvas.drawRightString(width - 1.45 * cm, 0.55 * cm, f"Page {doc.page}")
    canvas.restoreState()


def render(source: Path, output: Path) -> None:
    markdown = source.read_text(encoding="utf-8")
    doc = SimpleDocTemplate(
        str(output),
        pagesize=A4,
        rightMargin=1.45 * cm,
        leftMargin=1.45 * cm,
        topMargin=1.1 * cm,
        bottomMargin=1.15 * cm,
        title="SBG Ops Dashboard - Guide de presentation enrichi",
        author="SBG Ops Dashboard",
    )
    story = build_story(markdown, doc.width)
    doc.build(story, onFirstPage=draw_page, onLaterPages=draw_page)


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: render_markdown_pdf.py <source.md> <output.pdf>")
        return 2
    source = Path(sys.argv[1])
    output = Path(sys.argv[2])
    output.parent.mkdir(parents=True, exist_ok=True)
    render(source, output)
    print(output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
