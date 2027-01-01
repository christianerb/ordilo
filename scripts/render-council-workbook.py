"""Render the family council's reusable A4 sheet and Liv's school week."""

import os
from pathlib import Path

from reportlab.lib.colors import HexColor

from workbook_pdf import (
    APRICOT, H, INK, LINE, M, MIST, PAPER, PEACH, RIGHT, SAND, SPAN, TEAL, W,
    WHITE, Workbook, verify_and_preview,
)

OUT = Path("public/ratgeber/vorlagen/familienrat.pdf")
GUIDE = "https://ordilo.de/ratgeber/familienrat-ablauf"
SAGE = "#E1EFE6"
os.environ.setdefault("SOURCE_DATE_EPOCH", "1798761600")
c = Workbook(OUT, "Unser Familienrat in 15 Minuten",
             "Eine Abmachung, fünf Schultage und ein gemeinsamer Rückblick")


def header(section, title, lines, art):
    c.box(0, 0, W, H, PAPER)
    c.label(M, 45, "Ordilo", 20)
    c.box(96, 31, 6, 6, APRICOT, 3)
    c.label(118, 43, section, 11.5, TEAL)
    c.art(art, 421, 10, 140)
    c.label(M, 88, title, 32, limit=385)
    for i, line in enumerate(lines):
        c.label(M, 113 + 16 * i, line, 12, limit=380)


def footer(number, anchor, caption):
    c.rule(M, 786, RIGHT)
    c.label(M, 806, "ordilo.de    /    " + caption, 11, TEAL, limit=295)
    c.linkURL(GUIDE + anchor, (M, H - 815, M + 295, H - 790), relative=0)
    c.label(RIGHT, 806, f"{number}   /   2", 11, TEAL, right=True)
    c.showPage()


def prompt(key, title, x, y, width, length):
    c.label(x, y, title, 11, TEAL, limit=width)
    c.field(key, title, x, y + 5, width, height=25, length=length, size=10.5)


def drawing():
    # The same little piece of paper holds a child's drawing or a short sentence.
    c.box(376, 162, 183, 141, SAGE, 12)
    c.box(386, 173, 163, 119, WHITE, 6)
    c.box(442, 167, 51, 12, PEACH, 1)
    c.label(396, 196, "Meine Idee als Bild oder Satz", 10.5, TEAL, limit=146)
    c.field("idee", "Was möchtest du ausprobieren?", 395, 259, 144,
            height=24, length=23, size=10.5)


def sheet():
    header("15 Minuten   /   Zum Ausfüllen", "Unser Familienrat",
           ["Erzählt reihum, was gut lief und wo es knifflig wurde.",
            "Wählt eine Sache, die ihr diese Woche ausprobieren wollt."], "familie")
    c.label(M, 171, "Was vereinbaren wir?", 19)
    prompt("behalten", "Was klappt schon gut?", M, 195, 320, 51)
    prompt("szene", "Wann wurde es schwierig?", M, 248, 320, 51)
    drawing()
    prompt("plan", "Wer behält den Überblick und tut was zuerst?", M, 324, 267, 43)
    prompt("kind", "Was möchte unser Kind selbst tun?", 320, 324, 239, 38)
    prompt("hilfe", "Was oder wer erinnert uns daran?", M, 376, 267, 43)
    prompt("termin", "Wann reden wir wieder? Tag und Uhrzeit", 320, 376, 239, 38)

    c.label(M, 445, "Wer hat daran gedacht?", 19)
    c.label(M, 466, "Tragt kurze Stichworte ein. Hakt „Entfällt“ nur an, wenn es keinen Anlass gab.",
            11.5, limit=SPAN)
    c.box(M, 480, SPAN, 29, TEAL, 6)
    cols = [
        ("start", "Wer tat was zuerst?", 72, 148, 23),
        ("impuls", "Was gab den Anstoß?", 232, 147, 23),
        ("suche", "Morgens gesucht?", 391, 98, 15),
    ]
    c.label(43, 499, "Tag", 10.5, PAPER)
    for _, title, x, width, _ in cols:
        c.label(x, 499, title, 10.5, PAPER, limit=width)
    c.label(508, 499, "Entfällt", 10.5, PAPER)
    for i, day in enumerate(["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag"]):
        y = 512 + i * 29
        c.label(43, y + 17, day[:2], 11, TEAL)
        for key, title, x, width, length in cols:
            c.field(f"tag{i+1}_{key}", f"{day} · {title}", x, y, width,
                    height=24, length=length, size=10.5)
        c.tick(f"tag{i+1}_entfaellt", f"{day} · Kein Anlass", 518, y + 5)

    question = "Wer bat selbst um Hilfe? Wobei?"
    c.label(M, 671, question, 11, TEAL, limit=173)
    c.field("bitte", question, 217, 654, 342, height=23, length=54, size=10.5)

    c.label(M, 703, "Unser Rückblick", 19)
    prompt("leichter", "Was ging leichter?", M, 723, 150, 24)
    prompt("gedacht", "Wer musste noch mitdenken?", 199, 723, 164, 26)
    prompt("weiter", "Was ändern oder behalten wir?", 376, 723, 183, 29)
    c.label(M, 771, "Sprecht über den Ablauf, ohne Punkte zu vergeben. Kürzel reichen. Schützt eure Kopie.",
            11, MIST, limit=SPAN)
    footer(1, "#turnbeutel", "Die Beispielwoche zum Nachlesen")


def shoe():
    # A sketched trainer, like the picture Liv pins above the low hook.
    c.saveState()
    c.translate(427, H - 240)
    c.rotate(6)
    c.setLineCap(1)
    c.setLineJoin(1)
    c.setLineWidth(2.3)
    c.setStrokeColor(HexColor(TEAL))
    c.setFillColor(HexColor(PEACH))
    p = c.beginPath()
    p.moveTo(0, 0)
    p.lineTo(4, 36)
    p.curveTo(14, 22, 24, 23, 33, 43)
    p.lineTo(61, 20)
    p.curveTo(83, 18, 86, 13, 86, 0)
    p.close()
    c.drawPath(p, fill=1)
    c.line(2, 8, 84, 7)
    for x, y in [(32, 29), (40, 23), (48, 17)]:
        c.line(x, y, x+8, y+10)
    c.setStrokeColor(HexColor(APRICOT))
    for x, y in [(0, 16), (13, 13), (19, 1)]:
        c.line(74+x*.52, 36+y*.55, 74+x, 36+y+3)
    c.restoreState()


def example():
    header("Familienrat   /   Erfundene Beispielwoche", "Wo ist mein Turnbeutel?",
           ["Montagmorgen, kurz vor dem Bus. Kim sucht die Turnschuhe",
            "in drei Taschen. Abends reden Kim, Jo und Liv darüber."], "erinnerung")
    c.box(M, 155, SPAN, 129, SAGE, 13)
    c.label(52, 183, "„Die Jacke hängt immer davor.“", 18, limit=330)
    for i, line in enumerate([
        "Liv wählt einen freien Haken neben der Tür und malt",
        "einen Schuh dafür. Jo prüft nach dem Abendessen",
        "den Stundenplan und legt die Sachen bereit. Liv packt",
        "den Beutel und hängt ihn unter das Bild.",
    ]):
        c.label(52, 207 + i * 17, line, 12, limit=323)
    c.box(392, 169, 151, 101, WHITE, 6)
    c.box(442, 163, 51, 12, PEACH, 1)
    shoe()
    c.label(421, 256, "Livs Idee für die Tür", 10.5, TEAL, limit=116)

    c.label(M, 320, "Gleicher Beutel, anderer Anstoß", 20)
    for i, (day, title, detail) in enumerate([
        ("Mo", "Kim fragt vor dem Bus nach dem Beutel.", "Alle suchen die Schuhe. Am Abend ist Familienrat."),
        ("Di", "Kim fragt Jo, ob morgen Sport ist.", "Erst jetzt prüft Jo den Plan. Liv packt für Mittwoch."),
        ("Mi", "Liv sieht das Bild an der Tür.", "Der Beutel ist gleich zur Hand. Niemand muss suchen."),
        ("Do", "Jo prüft selbst den Plan. Freitag ist zusätzlich Sport.", "Liv packt und bittet Jo, beim Knoten zu helfen."),
        ("Fr", "Liv sieht den Schuh und nimmt den Beutel mit.", "Wieder kein Suchen. Nach dem Abendessen reden alle drei."),
    ]):
        y = 337 + i * 53
        if i:
            c.rule(87, y, RIGHT, LINE, .5)
        c.box(M, y + 8, 36, 36, PEACH if i in (1, 3) else SAND, 18)
        c.label(46, y + 30, day, 11.5, TEAL)
        c.label(87, y + 21, title, 13.5, limit=RIGHT-87)
        c.label(87, y + 39, detail, 11.5, MIST, limit=RIGHT-87)
    c.box(M, 616, SPAN, 117, SAND, 13)
    c.label(52, 645, "„Donnerstag wollte ich schon wieder fragen.“", 17.5, limit=487)
    for i, line in enumerate([
        "Kim hat den Plan noch im Kopf, obwohl Jo ihn selbst prüft. Liv möchte das Bild",
        "behalten. Jo schaut nächste Woche beim Abräumen in den Plan und meldet sich,",
        "wenn etwas fehlt. Kim lässt die Frage nach dem Sport weg.",
    ]):
        c.label(52, 669 + i * 18, line, 12, limit=487)
    c.label(M, 757, "Wenn es keinen Sport gibt, passt „Entfällt“. Livs Bitte um Hilfe mit dem Knoten",
            11.5, TEAL, limit=SPAN)
    c.label(M, 773, "gehört in die Zeile unter der Tabelle. Ans Packen hat Liv selbst gedacht.",
            11.5, TEAL, limit=SPAN)
    footer(2, "#rueckblick", "Fragen für euren Rückblick")


sheet()
example()
c.save()
verify_and_preview(OUT, pages=2, count=31)
