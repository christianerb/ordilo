"""Build the fillable Ordilo shift planner from local fonts and illustrations."""

import os
from pathlib import Path

from workbook_pdf import (
    APRICOT, H, INK, M, MIST, PAPER, PEACH, RIGHT, SAND, SKY, SPAN, TEAL,
    W, WHITE, Workbook, verify_and_preview,
)

OUT = Path("public/ratgeber/vorlagen/schichtplan-eltern.pdf")
GUIDE = "https://ordilo.de/ratgeber/wochenplanung-berufstaetige-eltern"
# Keep rebuilds stable for this edition (26 December 2026).
os.environ.setdefault("SOURCE_DATE_EPOCH", "1798243200")
c = Workbook(
    OUT, "Schichtplan für Eltern – Wer holt ab?",
    "Kita-Wege, zwei Wochenpläne und eine Vertretung bei Schichtwechsel",
)
box, line, label, art, field, tick = c.box, c.rule, c.label, c.art, c.field, c.tick


def header(page, theme, title, section, fragment):
    box(0, 0, W, H, PAPER)
    box(0, 0, W, 157 if page == 1 else 124, theme)
    label(M, 42, "Ordilo", 19)
    box(92, 29, 6, 6, APRICOT, 3)
    label(RIGHT, 40, "Schichtplan für Eltern    /    " + section, 10, TEAL, right=True)
    label(M, 77, title, 13, TEAL)
    line(M, 788, RIGHT)
    label(M, 810, "ordilo.de   /   Zum Ratgeber", 10, TEAL)
    c.linkURL(GUIDE + "#" + fragment, (M, H-818, M+142, H-792), relative=0)
    label(RIGHT, 810, f"{page}   /   4", 10, TEAL, right=True)


def departure():
    header(1, PEACH, "Zwei Wochen mit wechselnden Diensten", "Abfahrtszeit", "rueckwaerts")
    label(M, 134, "Wer holt ab?", 52)
    art("kalender", 377, 37, 178)
    label(M, 186, "Erst rechnen, dann zusagen.", 18)
    label(M, 208, "Füllt die Felder am Bildschirm aus oder druckt die Seiten aus.", 11)
    label(M, 224, "Für den Kühlschrank reichen die Wochenpläne auf Seite 2 und 3.", 11)
    box(M, 248, SPAN, 128, INK, 16)
    label(M+17, 273, "Sams Weg zur Kita · Woche B", 13, WHITE)
    for i, (time, note) in enumerate([
        ("16:30", "Kita schließt"), ("16:20", "An der Tür"),
        ("15:30", "Spätester Start"), ("15:26", "Los zur Bahn"),
    ]):
        x = M + 17 + 125*i
        label(x, 309, time, 25, WHITE)
        label(x, 328, note, 10, PEACH)
        if i < 3:
            label(x+84, 306, "–", 19, "#F0B4A0")
    label(M+17, 356, "Die Bahn fährt um 15:34 Uhr. Sam braucht acht Minuten zum Gleis.", 11, WHITE)
    label(M, 415, "Wann musst du aufbrechen?", 21)
    label(M, 439, "Zieh die Minuten selbst ab und trage rechts deine Zeiten ein.", 11, MIST)
    rows = [
        ("Die Kita schließt", "16:30 Uhr", "Uhr"),
        ("Zeit für Jacke, Schuhe und Gespräch abziehen", "− 10 Min.", "Min."),
        ("Spätestens an der Tür sein", "16:20 Uhr", "Uhr"),
        ("Den ganzen Weg abziehen, auch die Fußwege", "− 40 Min.", "Min."),
        ("Reserve für Verspätungen abziehen", "− 10 Min.", "Min."),
        ("Spätestens aufbrechen", "15:30 Uhr", "Uhr"),
        ("Mit Fahrplan oder Verkehr tatsächlich los", "15:26 Uhr", "Uhr"),
    ]
    label(354, 465, "Sam", 10, TEAL)
    label(449, 465, "Du", 10, TEAL)
    for i, (name, example, unit) in enumerate(rows):
        top = 473 + i * 36
        if i in (2, 5, 6):
            box(M, top, SPAN, 34, PEACH if i == 6 else SAND, 7)
        label(M + 9, top + 21, name, 11, limit=302)
        label(354, top + 21, example, 11, TEAL)
        field(f"weg_{i}", name + (" (Uhrzeit)" if unit == "Uhr" else " (Minuten)"), 449, top+4, 66, 24, 6, 11)
        label(524, top + 21, unit, 10, TEAL)
    label(M, 753, "Geht es morgens auch? Prüft, wann die Kita öffnet und wie lange ihr danach", 11)
    label(M, 769, "bis zur Arbeit braucht. Wer nach dem Nachtdienst schläft, braucht diese Zeit frei.", 11)
    c.showPage()


def week(letter, page, theme, icon):
    header(page, theme, "Bringen und Abholen", "Woche " + letter, "uebergabe")
    label(M, 111, "Woche " + letter, 34)
    label(218, 104, "ab", 11)
    field(letter+"_ab", "Woche "+letter+" ab Datum", 239, 85, 114, 25, 12)
    art(icon, 427, 40, 118)
    label(M, 151, "Tragt Kürzel und Uhrzeit ein. Beispiel für die Abholung „Jo 16:10“.", 11)
    label(M, 168, "Hakt den Tag ab, wenn beide Wege geklärt sind und die Person abholen darf.", 11)
    box(M, 189, SPAN, 34, TEAL, 10)
    for x, name in [(45, "Tag"), (98, "Dienst"), (200, "Bringen"), (305, "Abholen"),
                    (410, "Vertretung"), (513, "Klar?")]:
        label(x, 210, name, 10.5, WHITE)
    for i, day in enumerate(["Montag", "Dienstag", "Mittwoch", "Donnerstag",
                             "Freitag", "Samstag", "Sonntag"]):
        y = 226 + i * 53
        if i % 2 == 0 or i == 5:
            box(M, y, SPAN, 51, theme if i >= 5 else SAND, 8)
        label(46, y+30, day[:2], 13, TEAL)
        key = f"{letter}_{i}_"
        prefix = f"Woche {letter}, {day}, "
        for j, (x, name) in enumerate([(94, "Dienst"), (197, "Bringen"),
                                      (302, "Abholen"), (407, "Vertretung")]):
            field(key+str(j), prefix+name, x, y+9, 94, 31, 14)
        tick(key+"ok", prefix+"beide Wege geklärt", 520, y+17)
    label(M, 631, "Wo fehlt noch eine Zusage?", 19)
    for j, (x, width, text, length) in enumerate([
        (M, 145, "Tag und Zeitraum", 21), (194, 193, "Wer fragt bei wem nach?", 30),
        (400, RIGHT-400, "Antwort bis", 24),
    ]):
        label(x, 658, text, 10.5, TEAL)
        field(f"{letter}_frage_{j}", f"Woche {letter}, {text}", x, 667, width, 28, length)
    label(M, 724, "Was tun wir ohne Zusage? Wer kümmert sich darum?", 11, TEAL)
    field(letter+"_ersatz", f"Woche {letter}, Alternative und Zuständigkeit", M, 732, SPAN, 32, 80)
    c.showPage()


def handoff():
    header(4, "#E4EFE9", "Kurzfristiger Wechsel", "Übergabe", "schichttausch")
    label(M, 111, "Wenn der Plan kippt", 32)
    art("regen", 424, 45, 122)
    label(M, 155, "Dienst getauscht? Ändert zuerst die alte Abholung im Kalender.", 11)
    label(M, 172, "Lasst sie offen, bis ihr die neue Absprache bestätigt habt.", 11)
    box(M, 197, SPAN, 112, PEACH, 14)
    label(M+16, 222, "Eine Bitte zum Übernehmen", 12, TEAL)
    label(M+16, 250, "„Kannst du am Mittwoch um 16:10 Uhr abholen und bis 17 Uhr", 15)
    label(M+16, 271, "bei uns bleiben? Ich löse dich dann ab. Gib mir bitte heute", 15)
    label(M+16, 292, "bis 18 Uhr Bescheid, auch wenn es nicht klappt.“", 15)
    label(M, 348, "Unsere Übergabe", 22)
    for i, name in enumerate([
        "Wann und wo ist die Abholung? Wer übernimmt sie?",
        "Wer bleibt danach beim Kind, bis wann und wo?",
        "Wer löst ab? Wie erfährt die Vertretung von einer Verspätung?",
    ]):
        top = 377 + i * 66
        label(M, top, name, 11.5, TEAL)
        field(f"wechsel_{i}", name, M, top+7, SPAN, 32, 80)
    for i, text in enumerate([
        "Die Vertretung hat für den ganzen Zeitraum zugesagt.",
        "Mit der Einrichtung ist geklärt, wer das Kind abholen darf.",
        "Kalender und Erinnerungen sind geändert. Alle Beteiligten wissen Bescheid.",
    ]):
        tick(f"wechsel_klar_{i}", text, M, 571+i*28)
        label(M+25, 583+i*28, text, 11.5)
    box(M, 666, SPAN, 85, SKY, 13)
    label(M+15, 690, "Die Zeit wird knapp und niemand antwortet?", 13)
    label(M+15, 712, "Ruft sofort in der Kita an und besprecht das weitere Vorgehen. Bleibt erreichbar,", 11)
    label(M+15, 729, "bis klar ist, wer das Kind wann übernimmt. Eine Nachricht allein reicht nicht.", 11)
    label(M, 771, "Nutzt Kürzel. Speichert die ausgefüllte Datei geschützt auf eurem Gerät.", 10.5, MIST)
    c.showPage()


departure()
week("A", 2, "#FBEBD6", "erinnerung")
week("B", 3, SKY, "schlaf")
handoff()
c.save()
verify_and_preview(OUT, pages=4, count=93)
