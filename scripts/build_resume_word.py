"""Generate the editable Word résumé from the same copy used by the PDF."""

from pathlib import Path
from shutil import copyfile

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
gap = False
bullet_group = False
for i, line in enumerate(lines):
    if not line:
        gap = True
        bullet_group = False
        continue
    if line.startswith("  ") or (bullet_group and line.startswith("• ")):
        previous.add_run().add_break()
        previous.add_run(("   " + line[2:]) if line.startswith("  ") else line)
        continue
    previous = document.add_paragraph()
    fmt = previous.paragraph_format
    fmt.line_spacing = Pt(9.6)
    fmt.space_before = Pt(3 if gap else 0)
    fmt.space_after = Pt(0)
    gap = False
    if i < 3:
        previous.alignment = WD_ALIGN_PARAGRAPH.CENTER
        fmt.left_indent = Pt(-23)
    # Use soft breaks for each block of bullets. This preserves tight rows
    # in previews that add their own spacing to individual paragraphs.
    bullet_group = line.startswith("• ")
    if bullet_group:
        fmt.left_indent = Pt(14)
    if i == 1:
        email, phone = line.split(" | ")
        previous.add_run(email).underline = True
        previous.add_run(" | " + phone)
    else:
        run = previous.add_run(line)
        run.bold = i == 0 or line in headings
        if i == 2:
            run.underline = True
            fmt.space_after = Pt(3)
    if line in headings:
        fmt.keep_with_next = True

output = base.parent / "public" / "cv"
target = output / "shalev-osher.docx"
document.save(target)
reopened = Document(target)
span = "\n".join(p.text for p in reopened.paragraphs)
assert "Ashkelon" not in span and all(period in span for period in ("2021–2026", "2023–2026"))
assert all(line in span for line in headings)

for legacy in ("shalev-osher-resume.docx", "shalev-osher-cv.docx"):
    copyfile(target, output / legacy)
