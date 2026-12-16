import { FIRST_VALUE_EXAMPLE as example } from "@ordilo/document-contract";
import {
  CalendarDays,
  Check,
  ClipboardList,
  Wallet,
} from "lucide-react-native";
import { useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";

import Animated, { useReducedMotion } from "react-native-reanimated";
import { select } from "@/src/lib/feedback";
import {
  listLayout,
  planItemEntering,
  stateEntering,
} from "@/src/theme/motion";
import { OrdiloButton } from "@/src/components/ui";
import { colors, radii, spacing, typography } from "@/src/theme/tokens";

const items = [
  {
    icon: CalendarDays,
    tint: colors.washBlue,
    title: "Emmas Ausflug in den Tierpark",
    detail: "12. Juni · 8 Uhr am Schultor",
  },
  {
    icon: Wallet,
    tint: colors.washApricot,
    title: "12 € überweisen",
    detail: "Bis zum 5. Juni",
  },
  {
    icon: ClipboardList,
    tint: colors.washSage,
    title: "Für Emma einpacken",
    detail: example.answer,
  },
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
  const reduceMotion = useReducedMotion();
  // Web layout animations inside a modal can detach rows from the flex flow.
  const native = Platform.OS !== "web";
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
    <View style={featured ? styles.demo : styles.paper}>
      <View style={featured ? styles.reading : styles.inline}>
        <Animated.Text
          key={stage}
          entering={!native || stage === "letter" ? undefined : stateEntering()}
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={featured ? styles.heading : styles.title}
        >
          {stage === "letter"
            ? example.title
            : planned
              ? "Im Beispielplan"
              : "Emmas Klassenausflug"}
        </Animated.Text>
        {stage === "letter" ? (
          <>
            <Text style={styles.body}>{example.letter}</Text>
            <Text style={styles.note}>{example.notice}</Text>
          </>
        ) : (
          <>
            {items.map(({ icon: Icon, title, detail, tint }, index) => (
              <Animated.View
                entering={
                  native ? planItemEntering(index, reduceMotion) : undefined
                }
                layout={reduceMotion || !native ? undefined : listLayout()}
                key={title}
                style={featured ? styles.resultRow : styles.row}
              >
                <View
                  style={
                    featured && [
                      styles.icon,
                      { backgroundColor: planned ? colors.washSage : tint },
                    ]
                  }
                >
                  {planned ? (
                    <Animated.View
                      entering={
                        native
                          ? planItemEntering(index, reduceMotion, true)
                          : undefined
                      }
                    >
                      <Check size={19} color={colors.harborBlue} />
                    </Animated.View>
                  ) : (
                    <Icon size={19} color={colors.harborBlue} />
                  )}
                </View>
                <View style={styles.copy}>
                  <Text style={styles.item}>{title}</Text>
                  <Text style={styles.note}>{detail}</Text>
                </View>
              </Animated.View>
            ))}
            {planned ? (
              <Animated.View
                entering={
                  !native
                    ? undefined
                    : reduceMotion
                      ? stateEntering()
                      : stateEntering().delay(95)
                }
                style={styles.followUp}
              >
                <Text style={styles.body}>
                  Ihr seht beide den Termin und könnt die Aufgaben aufteilen.
                </Text>
              </Animated.View>
            ) : null}
            {!featured || planned ? (
              <>
                {answered ? (
                  <View accessibilityLiveRegion="polite" style={styles.source}>
                    <Text style={styles.item}>
                      Die Fundstelle im Beispielbrief
                    </Text>
                    <Text style={styles.note}>
                      Im Brief steht „{example.quote}“
                    </Text>
                  </View>
                ) : (
                  <OrdiloButton
                    title={example.question}
                    variant="ghost"
                    onPress={() => setAnswered(true)}
                  />
                )}
              </>
            ) : null}
          </>
        )}
      </View>
      {stage === "letter" ? (
        <OrdiloButton
          size="lg"
          title="Was ist wichtig?"
          onPress={() => setStage("result")}
        />
      ) : !planned ? (
        <OrdiloButton
          size="lg"
          title="In den Beispielplan"
          onPress={() => {
            select();
            setStage("plan");
          }}
        />
      ) : onContinue ? (
        <OrdiloButton
          size="lg"
          title={featured ? "Loslegen" : "Eigenen Brief scannen"}
          onPress={onContinue}
        />
      ) : null}
      {!featured ? (
        <OrdiloButton
          title="Beispiel schließen"
          variant="ghost"
          onPress={() => {
            setAnswered(false);
            setStage("closed");
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  icon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  followUp: { alignSelf: "stretch" },
  demo: { flexGrow: 1, alignSelf: "stretch" },
  reading: {
    flexGrow: 1,
    justifyContent: "center",
    gap: spacing.lg,
    paddingVertical: spacing.xl,
  },
  heading: { ...typography.largeTitle, color: colors.harborBlueDarker },
  inline: { gap: 10 },
  resultRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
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
