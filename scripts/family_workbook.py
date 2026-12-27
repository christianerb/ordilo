"""Shared print layout and form checks for Ordilo workbooks."""

from io import BytesIO
import os
from pathlib import Path
import subprocess
import tempfile

from PIL import Image
from pypdf import PdfReader
from reportlab import rl_config
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

W, H = A4
M = 36
RIGHT = W - M
SPAN = RIGHT - M
INK, TEAL, APRICOT = "#193232", "#305460", "#E46018"
SAND, MIST, LINE = "#F7F5F1", "#625D54", "#A2B6B7"
PAPER, WHITE, PEACH, SKY = "#FDFCFA", "#FFFFFF", "#FBE6D6", "#E4F0FC"
pdfmetrics.registerFont(TTFont("Fig", "src/assets/fonts/Figtree.ttf"))
rl_config.useA85 = False


class Workbook(Canvas):
    def __init__(self, filename, epoch, title, subject):
        self.output = Path("public/ratgeber/vorlagen") / filename
        self.output.parent.mkdir(exist_ok=True, parents=True)
        os.environ.setdefault("SOURCE_DATE_EPOCH", epoch)
        super().__init__(str(self.output), pagesize=A4, invariant=True, lang="de-DE")
        self.setTitle(title)
        self.setAuthor("Ordilo")
        self.setCreator("Ordilo")
        self.setSubject(subject)

    def box(self, x, y, width, height, color, radius=0):
        self.setFillColor(HexColor(color))
        self.roundRect(x, H - y - height, width, height, radius, fill=1, stroke=0)

    def line_rule(self, x, y, end, color=LINE, weight=0.65):
        self.setLineWidth(weight)
        self.setStrokeColor(HexColor(color))
        self.line(x, H - y, end, H - y)

    def label(self, x, y, value, size=11, color=INK, *, right=False, limit=None):
        width = pdfmetrics.stringWidth(value, "Fig", size)
        if limit is not None and width > limit:
            raise ValueError(f"{value} is too wide ({width:.1f} > {limit:.1f})")
        start = x - width if right else x
        assert start >= 0 and start + width < W, value
        self.setFillColor(HexColor(color))
        self.setFont("Fig", size)
        self.drawString(start, H - y, value)

    def illustration(self, name, x, top, size):
        with Image.open(f"public/ordilo-{name}.webp") as image:
            encoded = BytesIO()
            image.save(encoded, format="JPEG", quality=91, optimize=True)
            encoded.seek(0)
            self.saveState()
            self.setBlendMode("Multiply")
            self.drawImage(ImageReader(encoded), x, H - top - size, size, size)
            self.restoreState()

    def field(self, name, tooltip, x, top, width, height=28, length=25, size=10):
        self.acroForm.textfield(
            name=name, tooltip=tooltip, x=x, y=H - top - height,
            width=width, height=height, fontName="Helvetica", fontSize=size,
            maxlen=length, fillColor=HexColor(WHITE), textColor=HexColor(INK),
            borderWidth=0, borderColor=None, forceBorder=False,
            fieldFlags="doNotScroll", annotationFlags="print",
        )
        self.line_rule(x, top + height + 1, x + width)

    def tick(self, name, tooltip, x, top):
        self.acroForm.checkbox(
            name=name, tooltip=tooltip, x=x, y=H - top - 15, size=15,
            buttonStyle="check", borderWidth=0.8, borderColor=HexColor(TEAL),
            fillColor=HexColor(WHITE), textColor=HexColor(INK),
            annotationFlags="print", fieldFlags="",
        )

    def finish(self, pages, field_count):
        self.save()
        reader = PdfReader(self.output)
        fields = reader.get_fields()
        assert len(reader.pages) == pages and len(fields) == field_count
        seen = set()
        for page in reader.pages:
            for ref in page["/Annots"]:
                widget = ref.get_object()
                if widget["/Subtype"] != "/Widget":
                    continue
                key = widget["/T"]
                assert key not in seen and widget["/TU"] and widget["/F"] & 4
                expected = "/Off" if widget["/FT"] == "/Btn" else ""
                assert fields[key]["/V"] == widget["/V"] == expected
                seen.add(key)
        assert seen == set(fields)

        # The preview is a raster of the actual first page, including its form outlines.
        with tempfile.TemporaryDirectory() as tmp:
            page = Path(tmp) / "preview"
            subprocess.run(["pdftoppm", "-f", "1", "-singlefile", "-scale-to-x", "600",
                            "-scale-to-y", "-1", "-png", str(self.output), str(page)], check=True)
            with Image.open(page.with_suffix(".png")) as cover:
                cover.save(self.output.with_suffix(".webp"), quality=90)
