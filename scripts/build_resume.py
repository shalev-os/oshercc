"""Reconstruct the photographed one-page résumé as searchable typeset text."""

from pathlib import Path
from shutil import copyfile
import pypdfium2 as pdfium
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen.canvas import Canvas


output = Path(__file__).resolve().parents[1] / "public" / "cv"
lines = Path(__file__).with_name("resume-source.txt").read_text(encoding="utf-8").splitlines()
pdf_path = output / "shalev-osher.pdf"
width, height = A4
pdf = Canvas(str(pdf_path), pagesize=A4, invariant=True)
pdf.setTitle("Shalev Osher — Résumé")
pdf.setAuthor("Shalev Osher")
pdf.setFillColorRGB(0, 0, 0)
font_size = 9.3
left = 57

# Centered three-line masthead, including the underlined contact links.
for i, line in enumerate(lines[:3]):
    y = height - 63 - 10.2 * i
    face = "Helvetica-Bold" if i == 0 else "Helvetica"
    pdf.setFont(face, font_size)
    pdf.drawCentredString(width / 2, y, line)
    if i:
        label = line.split(" | ")[0]
        start = (width - pdf.stringWidth(line, face, font_size)) / 2
        end = start + pdf.stringWidth(label, face, font_size)
        pdf.setLineWidth(0.35)
        pdf.line(start, y - 1.2, end, y - 1.2)
        url = "mailto:" + label if i == 1 else "https://" + label
        pdf.linkURL(url, (start, y - 2, end, y + 9), relative=0, thickness=0)

headings = {"Professional Summary", "Experience", "Education", "Skills", "Additional Information"}
y = height - 106
has_experience = False
for line in lines[4:]:
    if not line:
        y -= 10.4
        continue
    title = line in headings
    if line == "Experience":
        has_experience = True
    face = "Helvetica-Bold" if title else "Helvetica"
    size = font_size if has_experience or title else 8.9
    pdf.setFont(face, size)
    x = left
    if line.startswith("• "):
        pdf.circle(left + 14, y + 3.1, 1.55, fill=1, stroke=0)
        x = left + 28
        line = line[2:]
    elif line.startswith("  "):
        x = left + 28
        line = line[2:]
    if pdf.stringWidth(line, face, size) + x > width - 33:
        raise ValueError(f"Overwide line: {line}")
    pdf.drawString(x, y, line)
    y -= 10.25 if has_experience else 9.7
assert y > 49
pdf.save()

with pdfium.PdfDocument(pdf_path) as document:
    page = document[0]
    extracted = page.get_textpage().get_text_range()
    assert len(document) == 1 and all(period in extracted for period in ("2021–2026", "2023–2026")) and "Ashkelon" not in extracted
    preview = output / "shalev-osher-preview.webp"
    page.render(scale=1.65).to_pil().save(preview, quality=88)

copyfile(pdf_path, output / "shalev-osher-cv.pdf")
copyfile(preview, output / "shalev-osher-cv-preview.webp")
