import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { getFamilyAccess } from "@/src/lib/family-access";
import { getSupabase } from "@/src/lib/supabase";
import { colors, radii, spacing, typography } from "@/src/theme/tokens";
import { OrdiloButton } from "./ui";

// Never delay confirmation or prompt families who already share access.
export function FirstFamilyInvite({
  familyId,
  documentId,
}: {
  familyId: string;
  documentId: string;
}) {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let cancelled = false;
    async function check() {
      const { data, error } = await getSupabase()
        .from("documents")
        .select("id")
        .eq("family_id", familyId)
        .eq("status", "confirmed")
        .limit(2);
      if (cancelled || error || data?.length !== 1 || data[0].id !== documentId)
        return;
      const access = await getFamilyAccess(familyId);
      if (
        !cancelled &&
        access.success &&
        access.data.members.length === 1 &&
        access.data.members[0].is_owner &&
        access.data.invites.length === 0
      )
        setVisible(true);
    }
    void check().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [familyId, documentId]);

  if (!visible) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.title}>Gemeinsam leichter</Text>
      <Text style={styles.copy}>
        Mit einer Einladung könnt ihr Aufgaben aufteilen und beide auf alle
        Familienunterlagen zugreifen.
      </Text>
      <OrdiloButton
        title="Partner einladen"
        variant="outline"
        onPress={() =>
          router.push({ pathname: "/familie", params: { invite: "1" } })
        }
      />
      <OrdiloButton
        title="Kind hinzufügen"
        variant="ghost"
        onPress={() =>
          router.push({ pathname: "/familie", params: { child: "1" } })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    backgroundColor: colors.washSageSoft,
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
  },
  title: { ...typography.headline, color: colors.harborBlue },
  copy: { ...typography.timestamp, color: colors.graphite },
});
