"""Build the grandparents' pickup plan and its three-Tuesday example."""

import os
from pathlib import Path

from workbook_pdf import (
    APRICOT, H, INK, M, MIST, PAPER, PEACH, RIGHT, SAND, SPAN, TEAL, W,
    Workbook, verify_and_preview,
)

OUT = Path("public/ratgeber/vorlagen/grosseltern.pdf")
GUIDE = "https://ordilo.de/ratgeber/notfallordner-familie"
SAGE = "#E1EFE6"
os.environ.setdefault("SOURCE_DATE_EPOCH", "1798502400")
c = Workbook(OUT, "Abholplan für Oma und Opa",
             "Kita-Abholung und Übergabe mit einer Ausnahme für einen Tag")


def header(section, title, first, second, art):
    c.box(0, 0, W, H, PAPER)
    c.label(M, 45, "Ordilo", 20)
    c.box(96, 31, 6, 6, APRICOT, 3)
    c.label(119, 43, "Kita-Abholung    /    " + section, 11, TEAL)
    c.art(art, 414, 13, 150)
    c.label(M, 90, title, 32, limit=373)
    c.label(M, 117, first, 12, limit=373)
    c.label(M, 134, second, 12, limit=373)


def footer(number, anchor, caption):
    c.rule(M, 785, RIGHT)
    c.label(M, 806, "ordilo.de    /    " + caption, 11, TEAL, limit=285)
    c.linkURL(GUIDE + anchor, (M, H - 815, M + 285, H - 790), relative=0)
    c.label(RIGHT, 806, f"{number}   /   2", 11, TEAL, right=True)
    c.showPage()


def entry(key, title, x, y, width, length, context=""):
    c.label(x, y, title, 11, TEAL, limit=width)
    c.field(key, context + title, x, y + 6, width, height=26, length=length, size=11)


def worksheet():
    header("Vorlage", "Bei Oma und Opa",
           "Was bleibt gleich, was ändert sich nur an einem Tag?",
           "Füllt das Blatt gemeinsam aus. Ein Beispiel steht auf Seite 2.", "kalender")
    c.box(M, 158, SPAN, 70, SAND, 12)
    entry("tag", "Üblicher Wochentag", 51, 180, 168, 24)
    entry("stand", "Stand vom", 235, 180, 119, 14)
    entry("kontakt", "Wer informiert alle?", 370, 180, 174, 24)

    c.label(M, 262, "So läuft es normalerweise", 19)
    for x, title in [(157, "Wer?"), (299, "Um wie viel Uhr?"), (411, "Treffpunkt")]:
        c.label(x, 286, title, 11, TEAL)
    for key, title, y in [("abholen", "Kita-Abholung", 292), ("danach", "Danach übernimmt", 330)]:
        c.label(M, y + 18, title, 11.5)
        for suffix, hint, x, width, length in [
            ("wer", "Person", 157, 126, 18),
            ("zeit", "Uhrzeit", 299, 96, 12),
            ("ort", "Treffpunkt", 411, 148, 21),
        ]:
            c.field(key + "_" + suffix, title + " · " + hint, x, y, width,
                    height=26, length=length, size=11)
    permission = "Mit der Kita ist geklärt, wer abholen darf. Das Blatt ersetzt keine Abholerlaubnis."
    c.tick("erlaubnis", permission, M, 373)
    c.label(M + 24, 385, permission, 11, TEAL, limit=SPAN - 24)

    c.box(M, 408, SPAN, 68, PEACH, 12)
    c.label(51, 436, "Einmal anders", 18)
    c.label(51, 455, "Nur für diesen Tag", 11, MIST)
    entry("ausnahme", "Nur am", 218, 429, 128, 15)
    entry("wieder", "Wie gewohnt ab", 365, 429, 179, 23)

    entry("vertretung", "Wen fragen wir?", M, 504, 128, 18)
    entry("von", "Von", 180, 504, 74, 10, "Vertretung · ")
    entry("bis", "Bis", 270, 504, 74, 10, "Vertretung · ")
    entry("ort", "Wo übernimmt die Person?", 360, 504, 199, 28)
    entry("abloesung", "Wer löst sie wann und wo ab?", M, 560, SPAN, 75)
    entry("nachfrage", "Wer fragt nach?", M, 617, 128, 18)
    entry("frist", "Antwort bis", 180, 617, 164, 24)
    c.tick("zusage", "Die angefragte Person hat für diese Zeit zugesagt.", 361, 612)
    c.label(385, 624, "Zusage erhalten", 12)
    c.label(361, 645, "Ohne Antwort bleibt der Plan offen.", 11, MIST, limit=198)

    c.box(M, 671, SPAN, 72, SAGE, 12)
    entry("ersatz", "Wen rufen wir bei einer Absage oder Verspätung an?", 51, 695, SPAN - 30, 70)
    c.label(M, 767, "Kürzel reichen. Bewahrt das Blatt geschützt auf und ersetzt alte Kopien.", 11, MIST)
    footer(1, "#grosseltern", "Abholung mit den Großeltern klären")


def example():
    header("Beispiel", "Drei Dienstage im Januar",
           "Oma holt immer um 15:30 Uhr an der Kita ab.",
           "Nur am 19. Januar 2027 endet meine Schicht später.", "familie")

    def date(day, y, color):
        c.box(M, y, 71, 67, color, 13)
        c.label(M + 19, y + 34, day, 29)
        c.label(M + 20, y + 53, "Jan.", 12, TEAL)

    x = 127
    date("12", 169, SAND)
    c.label(x, 190, "Wie gewohnt", 19)
    c.label(x, 213, "Oma und mein Kind gehen zusammen zu ihr nach Hause.", 12)
    c.label(x, 230, "Dort übernehme ich um 17 Uhr.", 12)
    c.rule(M, 258, RIGHT)

    date("19", 279, PEACH)
    c.label(x, 299, "Heute fehlen 15 Minuten", 19)
    c.label(x, 322, "Oma muss um 17 Uhr los. Ich komme frühestens um 17:15 Uhr.", 12)
    c.box(x, 339, RIGHT - x, 65, SAND, 10)
    for left, time, text in [(142, "16:45", "Schichtende"), (278, "30 Min.", "Fahrt zu Oma"),
                             (421, "17:15", "Früheste Ankunft")]:
        c.label(left, 366, time, 20)
        c.label(left, 388, text, 11, TEAL)
    c.label(241, 368, "+", 19, TEAL)
    c.label(384, 368, "=", 19, TEAL)

    c.label(x, 435, "Noch offen", 14, TEAL)
    c.label(x, 455, "„Jo, kannst du am 19. von 16:50 bis 17:30 Uhr bei Oma aufpassen?“", 12)
    c.label(x, 472, "Fehlt am 15. Januar um 12 Uhr die Antwort, rufe ich Jo an.", 12)
    c.label(x, 489, "Bei einer Absage frage ich nach einem Schichttausch.", 12)

    c.label(x, 520, "Nach der Zusage", 14, TEAL)
    c.label(x, 540, "Ich informiere Oma und mein Kind. Um 16:50 Uhr übernimmt Jo.", 12)
    c.label(x, 557, "Oma und Jo haben zehn Minuten für die Übergabe. Gegen 17:15 Uhr", 12)
    c.label(x, 574, "löse ich Jo ab. Bei Verspätung rufe ich Jo gleich an und kläre,", 12)
    c.label(x, 591, "wer bis zu meiner Ankunft bleibt.", 12)
    c.rule(M, 616, RIGHT)

    date("26", 636, SAND)
    c.label(x, 657, "Wieder wie gewohnt", 19)
    c.label(x, 680, "Ich übernehme wieder selbst um 17 Uhr bei Oma.", 12)
    c.label(x, 697, "Im Kalender steht Jo nur am 19. Januar. Die übrigen Termine bleiben.", 12)

    c.box(M, 721, SPAN, 47, SAGE, 11)
    c.label(51, 750, "Am 19. fürs Kind", 11, TEAL)
    c.label(151, 750, "„Heute kommt Jo zu Oma und bleibt bei dir, bis ich da bin.“", 12)
    footer(2, "#ausnahme", "Die Bitte an Jo zum Kopieren")


worksheet()
example()
c.save()
verify_and_preview(OUT, pages=2, count=21)
