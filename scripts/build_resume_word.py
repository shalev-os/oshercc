"""Generate the editable Word résumé from the same copy used by the PDF."""

from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Mm, Pt, RGBColor

base = Path(__file__).resolve().parent
source = (base / "resume-source.txt").read_text(encoding="utf-8")
document = Document()
document.core_properties.title = "Shalev Osher — Résumé"
document.core_properties.author = "Shalev Osher"
section = document.sections[0]
section.page_width, section.page_height = Mm(210), Mm(297)
section.left_margin, section.right_margin = Pt(57), Pt(34)
section.top_margin, section.bottom_margin = Pt(53), Pt(40)
normal = document.styles["Normal"]
normal.font.name = "Arial"
normal.font.size = Pt(9)
normal.font.color.rgb = RGBColor(0, 0, 0)
normal.paragraph_format.line_spacing = Pt(9.6)
normal.paragraph_format.space_before = Pt(0)
normal.paragraph_format.space_after = Pt(0)
normal.paragraph_format.widow_control = False

headings = {"Professional Summary", "Experience", "Education", "Skills", "Additional Information"}
lines = source.splitlines()
for i, line in enumerate(lines):
    if line.startswith("  "):
        previous.add_run().add_break()
        previous.add_run(line[2:])
        continue
    previous = document.add_paragraph()
    fmt = previous.paragraph_format
    if not line:
        fmt.line_spacing = Pt(8)
    if i < 3:
        previous.alignment = WD_ALIGN_PARAGRAPH.CENTER
        fmt.left_indent = Pt(-23)
    if line.startswith("• "):
        fmt.left_indent = Pt(28)
        fmt.first_line_indent = Pt(-14)
        fmt.tab_stops.add_tab_stop(Pt(28))
        line = "•\t" + line[2:]
    run = previous.add_run(line)
    run.bold = i == 0 or line in headings
    if line in headings:
        fmt.keep_with_next = True
    if i == 1:
        run.text = ""
        email, phone = line.split(" | ")
        previous.add_run(email).underline = True
        previous.add_run(" | " + phone)
    elif i == 2:
        run.underline = True
        fmt.space_after = Pt(9)

target = base.parent / "public" / "cv" / "shalev-osher-cv.docx"
document.save(target)
reopened = Document(target)
span = "\n".join(p.text for p in reopened.paragraphs)
assert "Ashkelon" not in span and "2023–2026" in span
assert all(line in span for line in headings)
