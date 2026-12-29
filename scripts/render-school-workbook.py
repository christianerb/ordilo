"""Render an empty school handover sheet and a matching worked example."""

import os
from pathlib import Path

from reportlab.pdfbase.pdfmetrics import stringWidth

from workbook_pdf import (
    APRICOT, H, INK, M, MIST, PAPER, PEACH, RIGHT, SAND, SKY, SPAN, TEAL,
    W, WHITE, Workbook, verify_and_preview,
)

OUT = Path("public/ratgeber/vorlagen/schulstart.pdf")
GUIDE = "https://ordilo.de/ratgeber/schulanfang-checkliste"
SAGE = "#E1EFE6"
os.environ.setdefault("SOURCE_DATE_EPOCH", "1798416000")
c = Workbook(OUT, "Unser Schulstart – wer übernimmt?",
             "Rücklaufzettel für die erste Schulwoche mit ausgefülltem Beispiel")


def page(example):
    def entry(key, hint, x, top, width, value, length):
        if example:
            assert len(value) <= length and stringWidth(value, "Helvetica", 11) + 5 <= width, key
            c.label(x + 3, top + 18, value, 11.5, INK, limit=width - 6)
            c.rule(x, top + 28, x + width)
        else:
            c.field(key, hint, x, top, width, height=27, length=length, size=11)

    def heading(n, y, title):
        c.box(M, y - 17, 24, 24, PEACH, 12)
        c.label(M + 8, y, str(n), 13, INK)
        c.label(M + 33, y, title, 18, INK)

    c.box(0, 0, W, H, PAPER)
    c.label(M, 45, "Ordilo", 20)
    c.box(96, 31, 6, 6, APRICOT, 3)
    c.label(120, 43, "Schulstart    /    " + ("Beispiel" if example else "Rücklaufzettel"), 11, TEAL)
    c.art("erinnerung" if example else "schulbrief", 419, 21, 134)
    if example:
        c.label(M, 89, "Der erste Dienstag", 35)
        c.label(M, 114, "Zwischen Schulschluss und Essen liegen 45 Minuten.", 12)
        c.label(M, 131, "Wer in dieser Zeit übernimmt, klärt Jo mit der Schule.", 12)
    else:
        c.label(M, 89, "Unser Schulstart", 38)
        c.label(M, 114, "Nehmt für jeden Tag mit neuen Zeiten ein eigenes Blatt.", 12)
        c.label(M, 131, "Am Bildschirm oder auf Papier ausfüllen. Beispiel auf Seite 2.", 12)

    c.box(M, 155, SPAN, 78, SKY, 14)
    for key, x, width, title, value in [
        ("tag", 52, 145, "Tag oder Datum", "Erster Dienstag"),
        ("schluss", 219, 145, "Unterricht bis", "11:30 Uhr"),
        ("essen", 386, 156, "Mittagessen um", "12:15 Uhr"),
    ]:
        c.label(x, 179, title, 11, TEAL)
        entry(key, title, x, 189, width, value, 18)

    heading(1, 270, "Wer übernimmt nach dem Unterricht?")
    c.label(M, 293, "Die Essenszeit sagt nichts über die Aufsicht. Tragt nur bestätigte Absprachen ein.", 11.5)
    for x, title in [(148, "Ab wann?"), (237, "Wer?"), (387, "Treffpunkt")]:
        c.label(x, 321, title, 10.5, TEAL)
    for i, (prefix, title, time, who, place) in enumerate([
        ("uebergabe", "Übernahme", "11:30 Uhr", "Betreuung", "Klassenraum"),
        ("abholung", "Abholung", "15:00 Uhr", "Tante", "Seiteneingang"),
    ]):
        y = 328 + 41 * i
        c.label(M, y + 19, title, 12)
        for key, hint, x, width, value, length in [
            ("zeit", "Uhrzeit", 148, 73, time, 10),
            ("wer", "Person oder Gruppe", 237, 134, who, 19),
            ("ort", "Treffpunkt", 387, 171, place, 25),
        ]:
            entry(prefix + "_" + key, title + " · " + hint, x, y, width, value, length)

    if example:
        c.label(M, 425, "Die Betreuung hat bestätigt, dass die Tante abholen darf.", 11.5, TEAL)
    else:
        text = "Mit Schule oder Betreuung ist geklärt, dass diese Person abholen darf."
        c.tick("erlaubnis", text, M, 412)
        c.label(M + 24, 424, text, 11.5, TEAL)

    heading(2, 467, "Wer kümmert sich bis wann?")
    instructions = ("In der Woche davor teilen Jo und Sam die Fragen auf. Beide halten ihre Antworten fest."
                    if example else "Wer die Frage übernimmt, hakt auch nach. Notiert die Antwort oder den nächsten Schritt.")
    c.label(M, 490, instructions, 11.5, limit=SPAN)
    c.box(M, 506, SPAN, 29, TEAL, 8)
    for x, title in [(46, "Thema"), (151, "Kürzel"), (211, "Bis wann?"), (302, "Stand oder nächster Schritt")]:
        c.label(x, 525, title, 10.5, WHITE)
    for i, (key, title, owner, deadline, note) in enumerate([
        ("material", "Materialliste", "Sam", "Mittwoch", "Heft nach Rückfrage besorgt"),
        ("start", "Betreuung", "Jo", "Freitag", "Übergabe um 11:30 Uhr bestätigt"),
        ("abholen", "Abholerlaubnis", "Sam", "Donnerstag", "Zettel abgegeben, Tante eingetragen"),
    ]):
        y = 540 + i * 41
        if i != 1:
            c.box(M, y, SPAN, 39, SAND, 7)
        c.label(46, y + 24, title, 11)
        for suffix, hint, x, width, value, length in [
            ("wer", "Kürzel", 150, 49, owner, 6),
            ("frist", "Frist", 210, 80, deadline, 11),
            ("stand", "Stand oder nächster Schritt", 301, 248, note, 40),
        ]:
            entry(key + "_" + suffix, title + " · " + hint, x, y + 5, width, value, length)

    c.box(M, 679, SPAN, 73, SAGE, 13)
    c.label(M + 15, 702, "Was tun wir, wenn die Antwort fehlt?", 13)
    entry("plan", "Wer hakt wann nach und welche Alternative gibt es?", M + 15, 710,
          SPAN - 30, "Jo ruft Freitag um 9 Uhr die Schule an. Kann die Tante um 11:30 Uhr kommen?", 78)
    note = ("Alle Zeiten sind Beispiele. Maßgeblich sind eure Absprachen mit Schule und Betreuung."
            if example else "Nutzt Kürzel und speichert das Blatt geschützt. Es ersetzt keine Abholerlaubnis.")
    c.label(M, 774, note, 10.5, MIST, limit=SPAN)
    c.rule(M, 788, RIGHT)
    link = "Zum Beispiel im Ratgeber" if example else "Zur Checkliste im Ratgeber"
    c.label(M, 809, "ordilo.de   /   " + link, 10.5, TEAL)
    c.linkURL(GUIDE + ("#betreuung" if example else "#ruecklaufzettel"),
              (M, H - 817, M + 206, H - 792), relative=0)
    c.label(RIGHT, 809, "2   /   2" if example else "1   /   2", 10.5, TEAL, right=True)
    c.showPage()


page(False)
page(True)
c.save()
verify_and_preview(OUT, pages=2, count=20)
