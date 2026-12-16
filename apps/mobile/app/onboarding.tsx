import { useRouter } from "expo-router";
import { Camera, FileText, Images, Users } from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FirstValueExample } from "@/src/components/first-value-example";
import { OrdiloCharacter } from "@/src/components/ordilo-character";
import { OrdiloButton, Screen } from "@/src/components/ui";
import { useFamily } from "@/src/lib/family-context";
import { completeOnboarding, createFamily } from "@/src/lib/onboarding-actions";
import {
  DEFAULT_FAMILY_NAME,
  onboardingEntry,
  type FirstAction,
} from "@/src/lib/onboarding";
import { stepEntering, stepExiting } from "@/src/theme/motion";
import { colors, radii, spacing, typography } from "@/src/theme/tokens";
import { success } from "@/src/lib/feedback";

const networkError = "Das hat nicht geklappt. Bitte versuch es nochmal.";

export default function OnboardingScreen() {
  const router = useRouter();
  const { family, isLoading, refresh } = useFamily();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [created, setCreated] = useState<{ id: string; name: string } | null>(
    null,
  );
  // An interrupted setup already has a family. Resume at the document choice.
  const current = family ?? created;
  const [name, setName] = useState(DEFAULT_FAMILY_NAME);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await createFamily(name);
      if (result.success) setCreated(result.data);
      else setError(result.error);
    } catch {
      setError(networkError);
    } finally {
      setBusy(false);
    }
  }

  async function finish(action: FirstAction) {
    if (!current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await completeOnboarding(
        current.id,
        onboardingEntry(action),
      );
      if (!result.success) {
        setError(result.error);
        return;
      }
      void success();
      await refresh();
      router.replace("/(tabs)");
      if (action === "family") router.push("/familie");
      else if (action !== "browse")
        router.push({ pathname: "/scan", params: { auto: action } });
    } catch {
      setError(networkError);
    } finally {
      setBusy(false);
    }
  }

  if (isLoading && !current)
    return (
      <Screen>
        <ActivityIndicator color={colors.harborBlue} />
      </Screen>
    );
  const notice = error ? (
    <Text accessibilityRole="alert" style={styles.error}>
      {error}
    </Text>
  ) : null;
  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + spacing.lg },
          ]}
        >
          {!current ? (
            <Animated.View
              key="family-name"
              entering={stepEntering("forward", reduceMotion)}
              exiting={stepExiting()}
              style={styles.step}
            >
              <View style={styles.mascot}>
                <OrdiloCharacter size={72} />
              </View>
              <Text style={styles.title} accessibilityRole="header">
                Willkommen bei Ordilo!
              </Text>
              <Text style={styles.body}>
                Hier ist Platz für eure Briefe, Termine und Aufgaben. Du kannst
                allein starten und später andere einladen.
              </Text>
              <View style={styles.field}>
                <Text style={styles.label}>Wie soll eure Familie heißen?</Text>
                <TextInput
                  accessibilityLabel="Familienname"
                  editable={!busy}
                  maxLength={100}
                  selectTextOnFocus
                  value={name}
                  onChangeText={(text) => {
                    setName(text);
                    setError(null);
                  }}
                  onSubmitEditing={() => void create()}
                  style={styles.input}
                />
                <Text style={styles.hint}>
                  Den Namen kannst du später ändern.
                </Text>
              </View>
              {notice}
              <OrdiloButton
                size="lg"
                disabled={busy}
                title={busy ? "Wird erstellt …" : "Familie erstellen"}
                onPress={() => void create()}
              />
              <Text style={styles.hint}>
                Schon eingeladen? Öffne den Link aus deiner Einladung, um eurer
                Familie beizutreten.
              </Text>
            </Animated.View>
          ) : (
            <Animated.View
              key="ready"
              entering={stepEntering("forward", reduceMotion)}
              exiting={stepExiting()}
              style={styles.step}
            >
              <View style={styles.mascot}>
                <OrdiloCharacter size={72} />
              </View>
              <Text style={styles.hint}>„{current.name}“ ist startklar.</Text>
              <Text style={styles.title} accessibilityRole="header">
                Was hast du gerade zur Hand?
              </Text>
              <Text style={styles.body}>
                Ordilo findet Termine und Aufgaben. Du prüfst die Vorschläge und
                entscheidest, was in euren Plan kommt.
              </Text>
              {notice}
              <OrdiloButton
                size="lg"
                icon={<Camera color={colors.warmWhite} size={19} />}
                disabled={busy}
                title="Brief fotografieren"
                onPress={() => void finish("camera")}
              />
              <OrdiloButton
                size="lg"
                variant="outline"
                icon={<Images color={colors.graphite} size={19} />}
                disabled={busy}
                title="Foto auswählen"
                onPress={() => void finish("photos")}
              />
              <OrdiloButton
                size="lg"
                variant="outline"
                icon={<FileText color={colors.graphite} size={19} />}
                disabled={busy}
                title="PDF auswählen"
                onPress={() => void finish("file")}
              />
              <FirstValueExample />
              <OrdiloButton
                variant="ghost"
                disabled={busy}
                title="Erstmal umschauen"
                onPress={() => void finish("browse")}
              />
              <OrdiloButton
                variant="outline"
                icon={<Users color={colors.graphite} size={18} />}
                disabled={busy}
                title="Familie ergänzen"
                onPress={() => void finish("family")}
              />
              <Text style={styles.hint}>
                Kinder eintragen oder deinen Partner einladen geht auch später.
              </Text>
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.md,
  },
  mascot: { alignItems: "center", height: 72 },
  step: { alignSelf: "stretch", gap: 12 },
  title: { ...typography.largeTitle, color: colors.graphite },
  body: { ...typography.body, color: colors.mistDark },
  hint: { ...typography.timestamp, color: colors.mistDark },
  field: { gap: spacing.sm, paddingVertical: spacing.sm },
  label: { ...typography.headline, color: colors.graphite },
  input: {
    ...typography.body,
    color: colors.graphite,
    backgroundColor: colors.warmWhite,
    borderColor: colors.mistLight,
    borderWidth: 1,
    borderRadius: radii.sm,
    padding: 14,
  },
  error: { ...typography.timestamp, color: colors.destructive },
});
