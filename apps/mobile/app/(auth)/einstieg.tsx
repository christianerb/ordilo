import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BrushStroke, PaperWash } from "@/src/components/onboarding-art";
import { AuthHeroIllustration } from "@/src/components/auth-hero-illustration";
import { FirstValueExample } from "@/src/components/first-value-example";
import { OrdiloButton, Screen } from "@/src/components/ui";
import { colors, spacing, typography } from "@/src/theme/tokens";

export default function IntroScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const [demo, setDemo] = useState(false);
  const reduceMotion = useReducedMotion();
  const sheet = Platform.OS === "ios" && !reduceMotion;
  const loginAfterDismiss = useRef(false);
  const close = () => setDemo(false);
  const goToLogin = () => router.push("/(auth)/login");
  function finishDemo() {
    // UIKit must finish dismissing the presented controller before a push.
    loginAfterDismiss.current = Platform.OS === "ios" || Platform.OS === "web";
    close();
    if (!loginAfterDismiss.current) goToLogin();
  }
  function didDismiss() {
    if (!loginAfterDismiss.current) return;
    loginAfterDismiss.current = false;
    goToLogin();
  }
  const bottom = {
    paddingBottom: Math.max(spacing.lg, insets.bottom + spacing.sm),
  };
  return (
    <Screen>
      <PaperWash />
      <ScrollView contentContainerStyle={[styles.page, bottom]}>
        <View style={styles.header}>
          <Text style={styles.brand}>Ordilo</Text>
          <Pressable
            accessibilityRole="button"
            onPress={goToLogin}
            style={styles.link}
          >
            <Text style={styles.linkText}>Anmelden</Text>
          </Pressable>
        </View>
        <View style={styles.intro}>
          {fontScale <= 1.3 && height > 490 ? (
            <AuthHeroIllustration
              variant="einstieg"
              scale={Math.min(0.9, (width - 72) / 320, height / 850)}
            />
          ) : null}
          <Text accessibilityRole="header" style={styles.title}>
            Ein Brief weniger im Kopf.
          </Text>
          <BrushStroke />
          <Text style={styles.body}>
            Ordilo macht aus euren Briefen Termine und Aufgaben für die ganze
            Familie.
          </Text>
        </View>
        <OrdiloButton title="Loslegen" size="lg" onPress={goToLogin} />
        <OrdiloButton
          title="Beispiel ansehen"
          variant="ghost"
          size="lg"
          onPress={() => setDemo(true)}
        />
      </ScrollView>
      <Modal
        visible={demo}
        onRequestClose={close}
        presentationStyle={sheet ? "pageSheet" : "fullScreen"}
        animationType={reduceMotion ? "fade" : "slide"}
        allowSwipeDismissal={sheet}
        onDismiss={didDismiss}
      >
        <Screen>
          <PaperWash />
          <ScrollView contentContainerStyle={[styles.page, bottom]}>
            <View style={styles.header}>
              <Text style={styles.note}>Beispiel</Text>
              <Pressable
                accessibilityRole="button"
                onPress={close}
                style={styles.link}
              >
                <Text style={styles.linkText}>Schließen</Text>
              </Pressable>
            </View>
            <FirstValueExample featured onContinue={finishDemo} />
          </ScrollView>
        </Screen>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: {
    flexGrow: 1,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: { ...typography.heading, color: colors.harborBlue },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { ...typography.title, color: colors.harborBlue },
  note: { ...typography.body, color: colors.mistDark },
  intro: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: spacing.xl,
    gap: spacing.md,
  },
  title: {
    ...typography.largeTitle,
    textAlign: "center",
    color: colors.harborBlueDarker,
    maxWidth: 220,
  },
  body: {
    ...typography.body,
    color: colors.mistDark,
    textAlign: "center",
    maxWidth: 300,
  },
});
