import { useRouter } from "expo-router";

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

import { OrdiloCharacter } from "@/src/components/ordilo-character";
import { OrdiloButton, Screen } from "@/src/components/ui";
import { useFamily } from "@/src/lib/family-context";
import { completeOnboarding, createFamily } from "@/src/lib/onboarding-actions";
import { DEFAULT_FAMILY_NAME } from "@/src/lib/onboarding";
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

  async function finish(action: "import" | "browse") {
    if (!current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await completeOnboarding(current.id, action);
      if (!result.success) {
        setError(result.error);
        return;
      }
      void success();
      await refresh();
      router.replace("/(tabs)");
      if (action === "import") router.push("/scan");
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
                <OrdiloCharacter size={72} animated={false} />
              </View>
              <Text style={styles.title} accessibilityRole="header">
                Wie heißt eure Familie?
              </Text>
              <View style={styles.field}>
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
                  Du kannst den Namen später ändern.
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
                Schon eingeladen? Öffne deinen Einladungslink.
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
                <OrdiloCharacter size={72} animated={false} />
              </View>
              <Text
                style={[styles.title, styles.center]}
                accessibilityRole="header"
              >
                Dein erster Brief
              </Text>
              <Text style={[styles.body, styles.center]}>
                Ordilo findet Termine und Aufgaben. Du wählst aus, was in euren
                Plan kommt.
              </Text>
              {notice}
              <View style={styles.actions}>
                <OrdiloButton
                  size="lg"
                  disabled={busy}
                  title={busy ? "Einen Moment …" : "Brief hinzufügen"}
                  onPress={() => void finish("import")}
                />
                <OrdiloButton
                  size="lg"
                  variant="ghost"
                  disabled={busy}
                  title="Später"
                  onPress={() => void finish("browse")}
                />
              </View>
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
  center: { textAlign: "center" },
  actions: { gap: spacing.sm, paddingTop: spacing.lg },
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
