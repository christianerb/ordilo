"""Build the five-day closure planner and its worked example."""

import os
from pathlib import Path

from workbook_pdf import (
    APRICOT, H, INK, M, MIST, PAPER, PEACH, RIGHT, SAND, SPAN, TEAL, W,
    Workbook, verify_and_preview,
)

OUT = Path("public/ratgeber/vorlagen/schliesstage.pdf")
GUIDE = "https://ordilo.de/ratgeber/familienkalender-organisieren"
SAGE = "#E1EFE6"
os.environ.setdefault("SOURCE_DATE_EPOCH", "1798675200")
c = Workbook(OUT, "Fünf Schließtage planen",
             "Betreuung für Kita und Hort mit Wegen, Zusagen und Rückfragen planen")


def header(section, title, first, second, art):
    c.box(0, 0, W, H, PAPER)
    c.label(M, 45, "Ordilo", 20)
    c.box(96, 31, 6, 6, APRICOT, 3)
    c.label(119, 43, "Familienkalender    /    " + section, 11, TEAL)
    c.art(art, 426, 13, 134)
    c.label(M, 88, title, 31, limit=384)
    c.label(M, 113, first, 12, limit=384)
    c.label(M, 130, second, 12, limit=384)


def footer(number, anchor, caption):
    c.rule(M, 785, RIGHT)
    c.label(M, 806, "ordilo.de    /    " + caption, 11, TEAL, limit=300)
    c.linkURL(GUIDE + anchor, (M, H - 815, M + 300, H - 790), relative=0)
    c.label(RIGHT, 806, f"{number}   /   2", 11, TEAL, right=True)
    c.showPage()


def sheet():
    header("Kita und Hort", "Fünf Schließtage planen",
           "Plane von der Abfahrt bis zur Rückkehr. Halte Zusagen",
           "und Anfragen getrennt fest. Ein Vielleicht bleibt offen.", "kalender")
    for day in range(1, 6):
        y = 149 + (day - 1) * 119
        c.box(M, y, SPAN, 111, SAND, 12)
        c.box(48, y + 10, 25, 25, SAGE, 12.5)
        c.label(57, y + 28, str(day), 14, limit=15)
        for key, title, x, offset, width, length in [
            ("tag", "Tag und Datum", 84, 19, 83, 12),
            ("bedarf", "Bedarf mit Wegen", 179, 19, 110, 17),
            ("fest", "Zusage · wer, von wann bis wann?", 301, 19, 244, 40),
            ("offen", "Noch offen", 84, 69, 108, 17),
            ("anfrage", "Wen frage ich wofür?", 204, 69, 155, 25),
            ("rueckruf", "Wer hakt wann nach?", 371, 69, 174, 28),
        ]:
            c.label(x, y + offset, title, 10.5, TEAL, limit=width)
            c.field(f"tag{day}_{key}", f"Schließtag {day} · {title}",
                    x, y + offset + 5, width, height=25, length=length, size=10.5)
        c.tick(f"tag{day}_klar", f"Schließtag {day} · Betreuung geklärt", 53, y + 64)
        c.label(50, y + 93, "Klar", 10, TEAL)
    c.label(M, 755, "Setze den Haken erst, wenn die ganze Zeit geklärt ist. Seite 2 zeigt eine Beispielwoche.",
            11.5, limit=SPAN)
    c.label(M, 772, "Kürzel reichen. Speichere deine Kopie geschützt. Das Blatt ersetzt keine Abholerlaubnis.",
            10.5, MIST, limit=SPAN)
    footer(1, "#vorlage", "Vorlage für den Familienkalender")


def hour(y, times, split, left, right, left_open):
    # Zoom into one hour so the uncovered minutes are visible even on paper.
    x = M + 16
    width = SPAN - 32
    first = width * split / 60
    for start, size, text, gap in [(x, first, left, left_open),
                                   (x + first, width - first, right, not left_open)]:
        c.box(start, y, size, 28, PEACH if gap else TEAL, 0)
        c.label(start + 10, y + 19, text, 12, INK if gap else PAPER, limit=size - 20)
    c.label(x, y - 7, times[0], 11, TEAL)
    c.label(x + first - 13, y - 7, times[1], 11, TEAL)
    c.label(x + width, y - 7, times[2], 11, TEAL, right=True)


def example():
    header("Beispiel", "Wo fehlt noch jemand?",
           "Sam ist alleinerziehend. Der Frühdienst geht von 7 bis 14 Uhr.",
           "Mit den Wegen braucht Sam Hilfe von 6:30 bis 14:30 Uhr.", "erinnerung")
    c.label(M, 166, "2. bis 6. August 2027   ·   Eine erfundene Woche mit Betreuung zu Hause", 13, limit=SPAN)
    width = (SPAN - 4 * 7) / 5
    for i, (day, status, color) in enumerate([
        ("Mo, 2.8.", "Sam hat frei", SAND),
        ("Di, 3.8.", "Opa sagt zu", SAGE),
        ("Mi, 4.8.", "45 Min. offen", PEACH),
        ("Do, 5.8.", "Sam hat frei", SAND),
        ("Fr, 6.8.", "20 Min. offen", PEACH),
    ]):
        x = M + i * (width + 7)
        c.box(x, 181, width, 57, color, 10)
        c.label(x + 10, 204, day, 14, limit=width - 20)
        c.label(x + 10, 224, status, 11.5, limit=width - 20)
    c.label(M, 260, "Dienstag ist abgedeckt. Opa kommt um 6:15 Uhr und bleibt bis 14:45 Uhr.",
            11.5, limit=SPAN)

    def panel(y, title, detail, times, split, left, right, left_open, ask, reply):
        c.box(M, y, SPAN, 180, SAND, 12)
        c.label(M + 16, y + 30, title, 18, limit=235)
        c.label(RIGHT - 16, y + 29, detail, 11.5, TEAL, right=True, limit=242)
        hour(y + 64, times, split, left, right, left_open)
        c.label(M + 16, y + 119, ask, 12.5, limit=SPAN - 32)
        for j, line in enumerate(reply):
            c.label(M + 16, y + 142 + j * 17, line, 11.5, limit=SPAN - 32)

    panel(280, "Mittwoch am Morgen", "Jo hat von 7:15 bis 14:45 Uhr zugesagt.",
          ("6:30", "7:15", "7:30"), 45, "45 Minuten offen", "Jo", True,
          "„Jo, könntest du schon um 6:20 Uhr kommen? Ich muss um 6:30 Uhr los.“",
          ["Jo muss noch nachsehen. Sam lässt den Haken für Mittwoch frei und notiert",
           "für den 4. Juni um 12 Uhr einen Rückruf, falls Jo bis dahin nicht geantwortet hat."])
    panel(473, "Freitag am Nachmittag", "Opa hat von 6:15 bis 14:10 Uhr zugesagt.",
          ("13:30", "14:10", "14:30"), 40, "Opa", "20 Minuten offen", False,
          "„Opa, kannst du bis 14:45 Uhr bleiben? Ich bin gegen 14:30 Uhr zurück.“",
          ["Opa sagt zu. Sam ändert das Ende am Freitag auf 14:45 Uhr, streicht die",
           "Rückfrage für den 2. Juni und hakt den Tag ab. Jetzt bleiben 15 Minuten Reserve."])

    c.box(M, 669, SPAN, 100, SAGE, 12)
    c.label(M + 16, 697, "Jetzt fehlt nur noch Mittwoch von 6:30 bis 7:15 Uhr.", 16, limit=SPAN - 32)
    for i, line in enumerate([
        "Wenn Jo absagt, fragt Sam die Kita nach einer anderen Betreuung und prüft einen",
        "Schichttausch. Läuft eine Anmeldefrist, fragt Sam schon vorher bei der Kita nach.",
        "Bei einem anderen Treffpunkt rechnet Sam den Weg neu.",
    ]):
        c.label(M + 16, 719 + 16 * i, line, 11.5, limit=SPAN - 32)
    footer(2, "#nachhaken", "Nachrichten zum Kopieren")


sheet()
example()
c.save()
verify_and_preview(OUT, pages=2, count=35)
