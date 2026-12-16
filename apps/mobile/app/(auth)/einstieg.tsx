import { useRouter } from "expo-router";
import { ArrowRight } from "lucide-react-native";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AmbientFields } from "@/src/components/ambient-fields";
import { OrdiloCharacter } from "@/src/components/ordilo-character";

import { FirstValueExample } from "@/src/components/first-value-example";
import { OrdiloButton, Screen } from "@/src/components/ui";
import { colors, spacing, typography } from "@/src/theme/tokens";

export default function IntroScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { fontScale, height } = useWindowDimensions();
  const compact = height < 730;
  const largeText = fontScale > 1.3;

  const goToLogin = () => router.push("/(auth)/login");
  const primaryAction = (
    <OrdiloButton
      icon={<ArrowRight color={colors.warmWhite} size={20} />}
      onPress={goToLogin}
      size="lg"
      title="Mit eigenem Brief starten"
    />
  );

  return (
    <Screen>
      <View style={styles.canvas}>
        <AmbientFields variant="top" />
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            compact && styles.scrollContentCompact,
            {
              paddingBottom: Math.max(spacing.md, insets.bottom + spacing.sm),
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerBlock}>
            <View style={styles.brand}>
              <OrdiloCharacter size={compact ? 36 : 52} />
              <Text
                style={[styles.wordmark, compact && styles.wordmarkCompact]}
              >
                Ordilo
              </Text>
            </View>
            <Text style={[styles.tagline, compact && styles.taglineCompact]}>
              Ein Brief weniger im Kopf.
            </Text>
            {largeText ? primaryAction : null}
            <Text style={[styles.intro, compact && styles.introCompact]}>
              Fotografiere einen Brief. Ordilo findet Termine und Aufgaben für
              eure Familie. Du entscheidest, was ihr übernehmt.
            </Text>
          </View>

          <FirstValueExample featured />
          {largeText ? null : primaryAction}
          <Pressable
            accessibilityRole="button"
            onPress={goToLogin}
            style={[styles.loginLink, compact && styles.loginLinkCompact]}
          >
            <Text style={[typography.timestamp, styles.loginLinkText]}>
              Schon dabei? <Text style={styles.loginLinkAction}>Anmelden</Text>
            </Text>
          </Pressable>
        </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  canvas: {
    flex: 1,
  },
  scrollContent: {
    gap: 12,
    paddingTop: spacing.md,
  },
  scrollContentCompact: {
    gap: 6,
    paddingTop: 0,
  },
  headerBlock: {
    gap: 6,
  },
  wordmark: {
    color: colors.harborBlue,
    fontFamily: typography.display.fontFamily,
    fontSize: 30,
    lineHeight: 36,
  },
  wordmarkCompact: {
    fontSize: 26,
    lineHeight: 31,
  },
  tagline: {
    color: colors.graphite,
    fontFamily: typography.display.fontFamily,
    fontSize: 23,
    lineHeight: 29,
  },
  taglineCompact: {
    fontSize: 20,
    lineHeight: 25,
  },
  intro: {
    color: colors.mistDark,
    fontFamily: typography.body.fontFamily,
    fontSize: 15,
    lineHeight: 21,
    maxWidth: 320,
  },
  introCompact: {
    fontSize: 14,
    lineHeight: 19,
  },
  loginLink: {
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  loginLinkCompact: {
    paddingVertical: 2,
  },
  loginLinkText: {
    color: colors.mistDark,
  },
  loginLinkAction: {
    color: colors.harborBlue,
    fontFamily: typography.title.fontFamily,
    textDecorationLine: "underline",
  },
});
