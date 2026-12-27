"""Build the two-page daycare closure worksheet and its download preview."""

from family_workbook import (
    APRICOT, H, INK, M, PEACH, RIGHT, SAND, SKY, SPAN, TEAL, WHITE, Workbook,
)

GUIDE = "https://ordilo.de/ratgeber/mental-load-alleinerziehend"
c = Workbook(
    "kita-ausfall.pdf", "1798329600", "Kita geschlossen? Mein Morgenplan",
    "Betreuung, Dienstbeginn und Rückrufe bei kurzfristigem Kita-Ausfall",
)


def header(page, section, title, illustration, link, anchor):
    c.label(M, 45, "Ordilo", 21)
    c.box(98, 30, 6, 6, APRICOT, 3)
    c.label(124, 43, "Kita-Ausfall    /    " + section, 11, TEAL)
    c.label(34, 103, title, 41, limit=373)
    c.illustration(illustration, 404, 14, 161)
    c.line_rule(M, 783, RIGHT)
    c.label(M, 808, "ordilo.de   /   " + link, 10.5, TEAL, limit=222)
    c.linkURL(GUIDE + "#" + anchor, (M, H-814, M+222, H-792), relative=0)
    c.label(RIGHT, 808, f"{page}   /   2", 10.5, TEAL, right=True)


def section(y, number, title, hint):
    c.box(M, y-17, 25, 25, PEACH, 12.5)
    c.label(45, y+1, number, 12)
    c.label(71, y+2, title, 18)
    c.label(M, y+25, hint, 11.5, TEAL, limit=SPAN)


def row(y, items, x=M, height=30):
    for key, label, width, length in items:
        c.label(x, y, label, 11, TEAL, limit=width)
        c.field(key, label, x, y+6, width, height, length, 11)
        x += width + 18
    assert x - 18 <= RIGHT


def worksheet():
    header(1, "Mein Morgenplan", "Kita geschlossen?", "regen",
           "Zum Morgenplan im Ratgeber", "kita-ausfall")
    c.label(M, 132, "Kläre zuerst, ob deine Gruppe betroffen ist. Melde dich", 12.5, TEAL)
    c.label(M, 150, "direkt bei der Arbeit, auch wenn die Betreuung noch offen ist.", 12.5, TEAL)

    c.box(M, 181, SPAN, 113, SKY, 16)
    c.label(53, 207, "Was steht in der Nachricht der Kita?", 17)
    c.label(53, 227, "Trag nur ein, was feststeht. Bei ganztägiger Schließung bleibt das letzte Feld leer.", 11.5, TEAL)
    row(249, [
        ("tag", "Tag / Datum", 151, 14),
        ("info", "Nächste Info um", 151, 5),
        ("offen", "Öffnung bestätigt ab", 151, 5),
    ], x=53, height=28)

    section(331, "1", "Wann brauchst du Hilfe?",
            "Rechne vom Dienstbeginn zurück. Plane die Übergabe zu Hause vor deiner Abfahrt ein.")
    row(381, [
        ("dienst", "Dienstbeginn", 82, 5),
        ("weg", "Weg + Puffer (Min.)", 104, 3),
        ("los", "Abfahrt zu Hause", 93, 5),
        ("uebergabe", "Übergabe (Min.)", 89, 3),
        ("start", "Hilfe nötig ab", 83, 5),
    ])

    section(456, "2", "Wer kann die Zeit überbrücken?",
            "Frag, wie lange die Person bei Verspätung bleiben kann. Ohne klares Ja bleibt die Betreuung offen.")
    row(505, [
        ("wer", "Kürzel", 96, 8),
        ("ende", "Hilfe nötig bis", 108, 5),
        ("antwort", "Antwort bis", 108, 5),
        ("status", "Zusage, Absage oder offen?", 157, 12),
    ])

    section(580, "3", "Wann meldest du dich wieder?",
            "Bleibt die Kita zu und fehlt eine Vertretung? Vereinbare, wann ihr wieder sprecht.")
    row(628, [
        ("meldung", "Ich melde mich um", 133, 5),
        ("plan", "Mein nächster Schritt ohne Zusage", 372, 35),
    ])
    c.box(M, 688, SPAN, 70, SAND, 13)
    row(709, [
        ("rueckruf", "Wer ruft zurück? (Kürzel)", 165, 14),
        ("wann", "Rückruf bis", 135, 5),
        ("selbst", "Ich hake nach um", 155, 5),
    ], x=52, height=29)
    c.label(M, 775, "Nutze Kürzel. Speichere das Blatt geschützt oder fülle es auf Papier aus. Beispiel auf Seite 2.", 10, TEAL)
    c.showPage()


def step(y, time, title, lines):
    c.label(M, y, time, 19, TEAL)
    c.label(119, y, title, 16)
    for i, text in enumerate(lines):
        c.label(119, y+22+i*16, text, 11.7, limit=RIGHT-119)


def example():
    header(2, "Ein Beispiel", "Hilfe ab 7:20 Uhr", "erinnerung",
           "Drei Nachrichten zum Kopieren", "nachrichten")
    c.label(M, 132, "Um 6:35 Uhr meldet die Kita, dass deine Gruppe heute", 12.5, TEAL)
    c.label(M, 150, "erst um 10 Uhr öffnet. Dein Dienst beginnt um 8 Uhr.", 12.5, TEAL)
    c.box(M, 182, SPAN, 123, INK, 17)
    c.label(54, 209, "Wann muss die Vertretung da sein?", 16, WHITE)
    for x, time, caption in [(54, "8:00", "Dienstbeginn"), (233, "7:30", "Abfahrt zu Hause"),
                             (412, "7:20", "Hilfe vor Ort")]:
        c.label(x, 253, time, 30, WHITE)
        c.label(x, 279, caption, 11.5, PEACH)
    c.label(137, 249, "− 30 Min.", 13, "#F0B4A0")
    c.label(316, 249, "− 10 Min.", 13, "#F0B4A0")
    c.label(M, 331, "25 Minuten Fahrt und 5 Minuten Puffer ergeben 30 Minuten. Für die Übergabe zu Hause", 11.8, TEAL)
    c.label(M, 348, "brauchst du vorher noch 10 Minuten. Die Vertretung muss also um 7:20 Uhr da sein.", 11.8, TEAL)

    step(390, "6:35", "Arbeit informieren", [
        "„Meine Kinderbetreuung fällt aus. Ich weiß noch nicht, ob ich um 8 Uhr",
        "anfangen kann. Ich melde mich um 7:05 Uhr wieder.“",
    ])
    c.line_rule(M, 445, RIGHT)
    step(477, "6:40", "Um Antwort bis 7 Uhr bitten", [
        "„Kannst du von 7:20 bis 10:10 Uhr übernehmen und um 9:45 Uhr zur Kita",
        "losgehen? Bitte sag mir bis 7 Uhr Bescheid.“ Kläre mit der Kita, wer dein",
        "Kind bringen darf. Für den Weg sind 15 Minuten eingeplant, für die Übergabe 10.",
    ])
    c.line_rule(M, 548, RIGHT)
    step(581, "7:05", "Auch ohne Zusage zurückmelden", [
        "„Ich bringe mein Kind selbst. Wenn die Kita um 10 Uhr öffnet, bin ich",
        "frühestens um 10:40 Uhr da. Können wir den Beginn verschieben?“",
        "Rechne ab der Kita mit 10 Minuten Übergabe, 25 Minuten Weg und 5 Minuten",
        "Puffer. Vereinbare den neuen Beginn mit deiner Arbeitsstelle.",
    ])
    c.box(M, 672, SPAN, 92, PEACH, 15)
    c.label(53, 698, "Um 10 Uhr kommt nur eine neue Nachricht?", 15)
    c.label(53, 720, "Dann bleibt der Arbeitsbeginn offen. Das gilt auch, wenn die Kita den ganzen Tag", 11.6)
    c.label(53, 737, "geschlossen bleibt und niemand einspringt. So könntest du es vereinbaren.", 11.6)
    c.label(53, 754, "„Ihr ruft bis 9 Uhr zurück. Wenn ich nichts höre, melde ich mich um 9:10 Uhr.“", 11.6)
    c.showPage()


worksheet()
example()
c.finish(pages=2, field_count=17)
