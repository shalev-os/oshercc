"""Generate the downloadable PDF and preview from the public plain-text résumé."""

from pathlib import Path

import pypdfium2 as pdfium
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen.canvas import Canvas


output = Path(__file__).resolve().parents[1] / "public" / "cv"
source = (output / "shalev-osher-cv.txt").read_text(encoding="utf-8")
pdf_path = output / "shalev-osher-cv.pdf"
width, height = A4
margin = 38
canvas = Canvas(str(pdf_path), pagesize=A4, invariant=True)
canvas.setTitle("Shalev Osher | Technical Support & Infrastructure")
canvas.setAuthor("Shalev Osher")

y = height - 56
for i, line in enumerate(source.splitlines()):
    if not line:
        y -= 4
        continue
    title = i == 0
    section = i > 2 and line.isupper()
    role = " | " in line and i > 2
    font = "Helvetica-Bold" if title or section or role else "Helvetica"
    size = 25 if title else 9.5 if section or role else 9.1
    color = "#2545bf" if section else "#151820"
    canvas.setFont(font, size)
    canvas.setFillColor(HexColor(color))
    if section:
        y -= 4
    for j, part in enumerate(simpleSplit(line, font, size, width - 2 * margin - 10)):
        x = margin + (10 if j and line.startswith("- ") else 0)
        if y < 34:
            raise ValueError("Résumé exceeds the one-page layout")
        canvas.drawString(x, y, part)
        y -= 26 if title else 11.5
    if line == "linkedin.com/in/shalev-osher":
        canvas.linkURL("https://linkedin.com/in/shalev-osher", (margin, y + 10, margin + 120, y + 22), relative=0, thickness=0)

canvas.save()

with pdfium.PdfDocument(pdf_path) as document:
    page = document[0]
    extracted = page.get_textpage().get_text_range()
    assert len(document) == 1 and "2023–2026" in extracted
    assert "ashkelon" not in extracted.casefold()
    page.render(scale=2).to_pil().save(output / "shalev-osher-cv-preview.webp", quality=92)
