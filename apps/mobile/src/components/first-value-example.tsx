import { FIRST_VALUE_EXAMPLE as example } from "@ordilo/document-contract";
import {
  CalendarDays,
  Check,
  ClipboardList,
  Wallet,
} from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { OrdiloButton } from "@/src/components/ui";
import { colors, radii, spacing, typography } from "@/src/theme/tokens";

const items = [
  {
    icon: CalendarDays,
    title: "Emmas Ausflug in den Tierpark",
    detail: "12. Juni · 8 Uhr am Schultor",
  },
  { icon: Wallet, title: "12 € überweisen", detail: "Bis zum 5. Juni" },
  { icon: ClipboardList, title: "Für Emma einpacken", detail: example.answer },
];

/** The example plan exists only while this view is mounted. */
export function FirstValueExample({
  onContinue,
  featured = false,
}: {
  onContinue?: () => void;
  featured?: boolean;
}) {
  const [stage, setStage] = useState<"closed" | "letter" | "result" | "plan">(
    featured ? "letter" : "closed",
  );
  const [answered, setAnswered] = useState(false);
  if (stage === "closed") {
    return (
      <OrdiloButton
        title="Beispiel ausprobieren"
        variant="ghost"
        onPress={() => setStage("letter")}
      />
    );
  }
  const planned = stage === "plan";
  return (
    <View style={styles.paper}>
      <Text style={styles.label}>
        {featured ? "Beispiel ohne Anmeldung" : "Beispiel"} · Emmas Klasse
      </Text>
      <Text
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        style={styles.title}
      >
        {stage === "letter"
          ? example.title
          : planned
            ? "Im Beispielplan für euch beide"
            : "Das habe ich gefunden"}
      </Text>
      {stage === "letter" ? (
        <>
          <Text style={styles.body}>{example.letter}</Text>
          <OrdiloButton
            variant="outline"
            title="Was ist wichtig?"
            onPress={() => setStage("result")}
          />
        </>
      ) : (
        <>
          {items.map(({ icon: Icon, title, detail }) => (
            <View key={title} style={styles.row}>
              {planned ? (
                <Check size={19} color={colors.harborBlue} />
              ) : (
                <Icon size={19} color={colors.harborBlue} />
              )}
              <View style={styles.copy}>
                <Text style={styles.item}>{title}</Text>
                <Text style={styles.note}>{detail}</Text>
              </View>
            </View>
          ))}
          {planned ? (
            <Text style={styles.body}>
              Ihr seht beide den Termin und könnt die Aufgaben unter euch
              aufteilen.
            </Text>
          ) : (
            <OrdiloButton
              variant="outline"
              title="In den Beispielplan"
              onPress={() => setStage("plan")}
            />
          )}
          {answered ? (
            <View accessibilityLiveRegion="polite" style={styles.source}>
              <Text style={styles.item}>Die Fundstelle im Beispielbrief</Text>
              <Text style={styles.note}>Im Brief steht „{example.quote}“</Text>
            </View>
          ) : (
            <OrdiloButton
              title={example.question}
              variant="ghost"
              onPress={() => setAnswered(true)}
            />
          )}
          {onContinue ? (
            <OrdiloButton title="Eigenen Brief scannen" onPress={onContinue} />
          ) : null}
        </>
      )}
      <Text style={styles.note}>{example.notice}</Text>
      {!featured || stage !== "letter" ? (
        <OrdiloButton
          title={featured ? "Brief nochmal lesen" : "Beispiel schließen"}
          variant="ghost"
          onPress={() => {
            setAnswered(false);
            setStage(featured ? "letter" : "closed");
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  paper: {
    alignSelf: "stretch",
    backgroundColor: colors.warmWhite,
    borderColor: colors.mistLight,
    borderWidth: 1,
    borderRadius: radii.md,
    gap: 10,
    padding: spacing.md,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderTopColor: colors.mistLight,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  copy: { flex: 1 },
  source: {
    backgroundColor: colors.washSageSoft,
    padding: spacing.sm,
    borderRadius: radii.sm,
  },
  label: { ...typography.label, color: colors.harborBlue },
  title: { ...typography.display, color: colors.graphite },
  item: { ...typography.headline, color: colors.harborBlue },
  body: { ...typography.body, color: colors.graphite },
  note: { ...typography.timestamp, color: colors.mistDark },
});
