"""Build the Hebrew résumé DOCX; convert it to PDF with LibreOffice."""
from pathlib import Path
import re

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

document = Document()
document.core_properties.title = "שליו אושר | קורות חיים"
document.core_properties.author = "Shalev Osher"
document.core_properties.language = "he-IL"
section = document.sections[0]
section.page_width, section.page_height = Cm(21), Cm(29.7)
section.top_margin = section.bottom_margin = Cm(1.45)
section.left_margin = section.right_margin = Cm(1.8)
font_name = "Arial"

def property(parent, name, value=None):
    element = OxmlElement(f"w:{name}")
    if value is not None:
        element.set(qn("w:val"), str(value))
    parent.append(element)
    return element

# This is a Transitional Word document. Word mirrors the legacy "left"
# justification inside a bidi paragraph, so it draws against the right margin.
# Some Office/mobile readers do not apply the newer "start" value.
section_bidi = OxmlElement("w:bidi")
section._sectPr.insert_element_before(section_bidi, "w:rtlGutter", "w:docGrid", "w:sectPrChange")
default_language = document.styles.element.find(
    "./w:docDefaults/w:rPrDefault/w:rPr/w:lang", document.styles.element.nsmap
)
default_language.set(qn("w:val"), "he-IL")
default_language.set(qn("w:bidi"), "he-IL")

# Inline Latin segments are kept in their own left-to-right runs, while prose
# and paragraph layout retain real bidirectional semantics in editable Word.
def line(text, *, size=10.5, bold=False, gap=1.5, before=0, center=False, ltr=False, heading=False):
    p = document.add_paragraph(style="Heading 2" if heading else None)
    f = p.paragraph_format
    if center:
        f.alignment = WD_ALIGN_PARAGRAPH.CENTER
    f.space_before, f.space_after, f.line_spacing = Pt(before), Pt(gap), 1.04
    f.keep_with_next = heading or bold
    pp = p._p.get_or_add_pPr()
    bidi = OxmlElement("w:bidi")
    bidi.set(qn("w:val"), "0" if ltr else "1")
    pp.insert_element_before(bidi, "w:spacing", "w:jc")
    if not center:
        property(pp, "jc", "left")
    for part in re.split(r"\{([^{}]+)\}", text):
        if not part:
            continue
        run = p.add_run(part)
        rpr = run._r.get_or_add_rPr()
        run.font.name, run.font.size, run.font.bold = font_name, Pt(size), bold
        run.font.color.rgb = RGBColor.from_string("151820")
        fonts = rpr.find(qn("w:rFonts"))
        fonts.set(qn("w:cs"), font_name)
        property(rpr, "szCs", round(size * 2))
        if bold:
            bcs = OxmlElement("w:bCs")
            rpr.insert_element_before(bcs, "w:color", "w:sz", "w:szCs")
        hebrew = bool(re.search("[א-ת]", part))
        property(rpr, "rtl", "1" if hebrew else "0")
        language = property(rpr, "lang", "he-IL" if hebrew else "en-US")
        language.set(qn("w:bidi"), "he-IL")

def heading(text):
    line(text, size=11.5, bold=True, before=8, gap=2, heading=True)

def role(text):
    line(text, bold=True, before=4, gap=1)

def item(text):
    line("•  " + text)

line("שליו אושר", size=17.5, bold=True, center=True)
line("shalev@osher.cc | +972507223763", center=True, ltr=True)
line("linkedin.com/in/shalev-osher", center=True, ltr=True, gap=3)

heading("פרופיל מקצועי")
line("מומחה תמיכה טכנית בשרתי ייצור, בשירותי ענן ובמערכות תקשורת וטלפוניה. בעל ניסיון בחקירת תקלות, "
     "ניתוח לוגים ושאילתות מסד נתונים, עבודה עם צוותי פיתוח ושיפור תהליכי תמיכה תוך עמידה ביעדי {SLA}.")

heading("ניסיון מקצועי")
role("{Voicenter | 2021–2026}")
role("מומחה תמיכה טכנית {Tier 2 | 2023–2026}")
item("תמיכה מתקדמת בלקוחות עסקיים, כולל לקוחות אסטרטגיים, במערכות טלפוניה בענן, מוקדי שירות, רשתות ואינטגרציות {API}.")
item("חקירת תקלות ייצור באמצעות {Kibana}, {SQL}, {AWS} ו־{PRTG}, וטיפול בקריאות והסלמות ב־{Jira}.")
item("עבודה מול פיתוח ו־{DevOps}, בדיקות {QA} לתכונות ולשרתים ובנייה משותפת של כלי אבחון פנימיים.")
item("סיוע לצוות {Tier 1} בפתרון תקלות מורכבות ובהגדרות, והדרכה ותמיכה שוטפת למשתמשי קצה.")

role("מומחה תמיכה טכנית ללקוחות אסטרטגיים")
item("תמיכה בטלפוניה בענן וניהול תקלות מורכבות בארגונים, באתר הלקוח ומרחוק, עם {Asterisk} ו־{SQL}.")
item("כתיבת תיעוד ומדריכים טכניים, הדרכות ושיתוף פעולה עם צוותי הנדסה.")

role("תמיכה טכנית {Tier 1}")
item("אבחון תקלות קישוריות והגדרות {VoIP}, ומתן מענה ראשוני בטלפון, בדוא״ל ובמערכות קריאות.")
item("ניהול קריאות והסלמות, עדכון לקוחות ושיפור ביצועי מערכות ואבטחת רשת.")

role("בודק תוכנה {QA} | {ILDC | 2018–2021}")
item("בדיקות במעבדת {Sagemcom} לממירי {HOT (Altech)}, ובדיקות יומיות לעמידה במפרטים ובתקני איכות.")

role("שירות צבאי | צה״ל")
item("תחזוקת כלי רכב, אבחון תקלות באמצעות ציוד ייעודי והתקנה ותחזוקה של מערכות מכניות.")

heading("השכלה והסמכות")
line("הכשרת סייבר, פורנזיקה ממוחשבת ולוחמה בטרור | {Kernelios | 2023}")
line("הכשרה מעשית באבטחת סייבר, {MCSA} ו־{Linux} (450 שעות).")

heading("כישורים")
line("תמיכה ארגונית {Tier 1–2}, רשתות ו־{VoIP}, ניטור וניתוח לוגים: {AWS, Kibana, PRTG}.")
line("שאילתות {SQL}, ניתוח גורמי שורש, {QA}, ניהול קריאות ו־{SLA} ב־{Jira}, סביבות {Linux} ו־{Windows}.")

heading("שפות")
line("עברית: שפת אם | אנגלית: שוטפת.")

destination = Path(__file__).resolve().parents[1] / "public/cv/shalev-osher-he.docx"
document.save(destination)
