"""Render a reusable inbox for three letters, an exercise and its answer key."""

import os
from pathlib import Path

from workbook_pdf import (
    APRICOT, H, INK, M, MIST, PAPER, PEACH, RIGHT, SAND, SPAN, TEAL, W,
    Workbook, verify_and_preview,
)

OUT = Path("public/ratgeber/vorlagen/elternbriefe.pdf")
GUIDE = "https://ordilo.de/ratgeber/kita-schulbriefe-organisieren"
SAGE = "#E1EFE6"
os.environ.setdefault("SOURCE_DATE_EPOCH", "1798588800")
c = Workbook(OUT, "Elternpost aus Kita und Schule",
             "Eine Vorlage für drei Briefe, drei Übungen und ein Lösungsblatt")


def header(section, title, first, second, art):
    c.box(0, 0, W, H, PAPER)
    c.label(M, 45, "Ordilo", 20)
    c.box(96, 31, 6, 6, APRICOT, 3)
    c.label(119, 43, "Elternpost    /    " + section, 11, TEAL)
    c.art(art, 420, 15, 140)
    c.label(M, 89, title, 32, limit=378)
    c.label(M, 115, first, 12, limit=378)
    c.label(M, 132, second, 12, limit=378)


def footer(number, anchor, caption):
    c.rule(M, 785, RIGHT)
    c.label(M, 806, "ordilo.de    /    " + caption, 11, TEAL, limit=286)
    c.linkURL(GUIDE + anchor, (M, H - 815, M + 286, H - 790), relative=0)
    c.label(RIGHT, 806, f"{number}   /   3", 11, TEAL, right=True)
    c.showPage()


def sheet():
    header("Vorlage", "Was muss zurück?",
           "Nimm für jeden Brief einen Block. Trage nur ein, was gilt.",
           "Lass fehlende Fristen frei und notiere, wann du nachfragst.", "schulbrief")
    for i, color in enumerate((PEACH, SAGE, PEACH), 1):
        y = 158 + (i - 1) * 194
        c.box(M, y, SPAN, 181, SAND, 14)
        c.box(50, y + 13, 31, 31, color, 15.5)
        c.label(61, y + 34, str(i), 16)
        for key, title, x, dy, width, length in [
            ("anlass", "Anlass und Kürzel des Kindes", 95, 24, 233, 37),
            ("wer", "Wer übernimmt?", 344, 24, 99, 15),
            ("antwort", "Was geht an wen und auf welchem Weg?", 52, 79, 310, 48),
            ("frist", "Frist laut Brief", 378, 79, 165, 24),
            ("termin", "Kalender · wann und wo?", 52, 134, 244, 38),
            ("offen", "Was prüfe ich wann noch einmal?", 312, 134, 231, 36),
        ]:
            c.label(x, y + dy, title, 11, TEAL, limit=width)
            c.field(f"brief{i}_{key}", f"Brief {i} · {title}", x, y + dy + 6, width,
                    height=27, length=length, size=11)
        c.tick(f"brief{i}_fertig", f"Brief {i} · Rückgabe erledigt", 461, y + 38)
        c.label(484, y + 50, "Erledigt", 11, limit=60)
    c.label(M, 748, "Hake die Rückgabe erst nach dem Absenden oder Abgeben ab. Die Übungen stehen auf Seite 2.",
            11, limit=SPAN)
    c.label(M, 768, "Kürzel reichen. Bewahre das Blatt geschützt auf. Es ersetzt keine Erklärung an die Schule.",
            10.5, MIST, limit=SPAN)
    footer(1, "#vier-fragen", "Vier Fragen für jeden Elternbrief")


def exercise():
    header("Übung", "Drei Briefe am Montag",
           "18. Januar 2027. Ein Brief auf Papier, zwei Nachrichten.",
           "Welche Antwort muss zuerst raus? Die drei Fälle sind erfunden.", "erinnerung")

    def letter(i, title, lines, prompt):
        y = 161 + (i - 1) * 200
        c.box(M, y, SPAN, 186, SAND, 14)
        c.label(53, y + 29, f"{i}    /    {title}", 17, limit=SPAN - 34)
        for j, line in enumerate(lines):
            c.label(53, y + 55 + j * 17, line, 12, limit=SPAN - 34)
        c.label(53, y + 135, prompt, 11.5, TEAL, limit=SPAN - 34)
        c.field(f"idee{i}", title + " · " + prompt, 53, y + 143, SPAN - 34,
                height=28, length=78, size=11)

    letter(1, "Kita · Zum Bauernhof", [
        "„Am Mittwoch, 20. Januar, treffen wir uns schon um 8:10 Uhr am Gartentor.",
        "Die bisherige Uhrzeit von 8:30 Uhr entfällt. Wir haben bereits alle",
        "Einverständniserklärungen. Eine Antwort ist nicht nötig.“",
    ], "Jo bringt das Kind. Was änderst du und wem gibst du Bescheid?")
    letter(2, "Grundschule · Einladung in der App", [
        "„Am Freitag, 22. Januar, feiern wir von 15 bis 17 Uhr unser Lesefest in der Aula.",
        "Bitte bestätigt den Erhalt und wählt bis Dienstag, 19. Januar, 18 Uhr in der",
        "Umfrage ‚Wir kommen‘ oder ‚Wir kommen nicht‘.“",
        "Du hast den Erhalt bestätigt. Wegen deines Spätdienstes könnt ihr nicht kommen.",
    ], "Welche Antwort fehlt noch? Bis wann muss sie ankommen?")
    letter(3, "Schule · Abschnitt zum Abtrennen", [
        "„Die Klassenfahrt findet vom 7. bis 9. Juni statt. Bitte geben Sie die unterschriebene",
        "Erklärung zur Teilnahme und zur Übernahme der Kosten von 95 Euro bis Freitag,",
        "22. Januar, im Original bei der Klassenleitung ab. Die Angaben zur Überweisung",
        "folgen in einem zweiten Brief.“",
    ], "Was muss bis Freitag zurück? Welche Angabe fehlt für die Zahlung?")
    c.label(M, 768, "Übertrage deine Antworten auf Seite 1. Vergleiche sie anschließend mit Seite 3.",
            11, MIST, limit=SPAN)
    footer(2, "#musterbriefe", "Die drei Briefe im Ratgeber")


def solutions():
    header("Lösungsblatt", "Die Absage kommt zuerst",
           "Die Umfrage endet am Dienstag. Sam antwortet gleich am",
           "Montag. So kann die Schule auch mit der Absage planen.", "kalender")

    def step(y, date, month, title, lines, color=SAND):
        c.box(M, y, 86, 79, color, 14)
        c.label(M + 12, y + 34, date, 18 if len(date) > 3 else 21, limit=64)
        c.label(M + 12, y + 56, month, 12, TEAL)
        c.label(142, y + 18, title, 17, limit=RIGHT - 142)
        for j, line in enumerate(lines):
            c.label(142, y + 40 + 17 * j, line, 11.5, limit=RIGHT - 142)

    step(166, "18.", "Januar", "Lesefest · in der App absagen", [
        "Sam wählt „Wir kommen nicht“, sendet die Antwort ab und prüft die",
        "Auswahl. „Gelesen“ allein lässt die Frage offen. Die Frist endet am",
        "19. Januar um 18 Uhr. Das Fest braucht keinen Kalendereintrag.",
    ], PEACH)
    step(275, "20.", "Januar", "Kita · den vorhandenen Termin ändern", [
        "Sam ändert 8:30 Uhr auf 8:10 Uhr. Die Kita braucht keine Antwort.",
        "Jo erfährt das am Montag. Mit 20 Minuten Fußweg und 5 Minuten",
        "Puffer geht Jo um 7:45 Uhr los. Treffpunkt ist das Gartentor.",
    ])
    step(384, "21.", "Januar", "Klassenfahrt · das Original abgeben", [
        "Sam klärt offene Fragen vor der Unterschrift und gibt die Erklärung",
        "zu Teilnahme und Kosten bei der Klassenleitung ab. Der Donnerstag",
        "ist selbst gewählt. Die Rückgabefrist endet am Freitag, 22. Januar.",
    ])
    step(493, "25.", "Januar", "Eigene Erinnerung · ist der zweite Brief da?", [
        "Sam schaut nach und fragt bei Bedarf in der Schule nach. Die Höhe",
        "der Kosten ist bekannt. Wann die 95 Euro fällig sind, ist noch offen.",
        "Der 25. Januar ist nur ein Vorschlag zum Nachsehen.",
    ], SAGE)
    step(602, "7. bis 9.", "Juni", "Kalender · drei Tage Klassenfahrt", [
        "Sam trägt die Fahrt für den 7. bis 9. Juni 2027 ein. Abfahrtszeit",
        "und Rückkehr ergänzt Sam, wenn die Schule die Zeiten mitteilt.",
    ])
    c.box(M, 710, SPAN, 57, SAND, 12)
    c.label(52, 733, "Fehlt dir ein Datum? So kannst du nachfragen.", 13, limit=SPAN - 32)
    c.label(52, 753, "„Bis wann soll die Zahlung eingehen und wo finde ich die Angaben zur Überweisung?“",
            11.5, limit=SPAN - 32)
    footer(3, "#beispiel", "Die Woche im Familienkalender")


sheet()
exercise()
solutions()
c.save()
verify_and_preview(OUT, pages=3, count=24)
