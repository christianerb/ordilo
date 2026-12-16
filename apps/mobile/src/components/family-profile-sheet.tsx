import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { getSupabase } from "@/src/lib/supabase";
import { ROLE_CHIPS } from "@/src/lib/onboarding";
import { addMember, renameFamily } from "@/src/lib/onboarding-actions";
import { colors, radii, spacing, typography } from "@/src/theme/tokens";
import { ConfirmDialog } from "./confirm-dialog";
import {
  OrdiloFormBody,
  OrdiloFormField,
  OrdiloFormFooter,
  OrdiloFormInput,
  OrdiloFormSheet,
} from "./sheet";
import { OrdiloButton } from "./ui";

export type ProfileMode = "rename" | "self" | "person";

export function FamilyProfileSheet({
  requiredProfile,
  members = [],
  mode,
  family,
  onClose,
  onSaved,
}: {
  requiredProfile?: string | null;
  members?: { id: string; name: string; linked_user_id?: string | null }[];
  mode: ProfileMode;
  family: { id: string; name: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const initial = mode === "rename" ? family.name : "";
  const [name, setName] = useState(initial);
  const [role, setRole] = useState("Kind");
  const [discard, setDiscard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selected, setSelected] = useState<string | null>(requiredProfile ?? null);
  const profiles = mode === "self" ? members.filter((m) => m.linked_user_id === null && (!requiredProfile || m.id === requiredProfile)) : [];

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "self" && selected) {
        const { error } = await getSupabase().rpc("link_my_family_profile", {
          p_family_id: family.id, p_member_id: selected,
        });
        if (error) setError("Das Profil konnte nicht verbunden werden. Bitte aktualisiere eure Familie.");
        else onSaved();
        return;
      }
      const result =
        mode === "rename"
          ? await renameFamily(family.id, name)
          : await addMember(family.id, {
              name,
              is_self: mode === "self",
              role: mode === "person" ? role : undefined,
            });
      if (result.success) onSaved();
      else setError(result.error);
    } catch {
      setError("Speichern hat nicht geklappt. Bitte versuch es nochmal.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <OrdiloFormSheet
      visible
      keyboardAvoiding
      dismissDisabled={busy}
      onClose={() => {
        if (busy) return;
        if (name !== initial || role !== "Kind") setDiscard(true);
        else onClose();
      }}
      title={
        mode === "rename"
          ? "Familienname ändern"
          : mode === "self"
            ? "Dein Profil"
            : "Person hinzufügen"
      }
      subtitle={
        mode === "person"
          ? "Ein Profil ordnet Briefe zu. Es gibt keinen Zugriff auf eure Unterlagen."
          : undefined
      }
    >
      <OrdiloFormBody>
        {requiredProfile ? (
          <Text style={styles.label}>Bist du {profiles[0]?.name}? Verbinde dieses Profil mit deinem Konto, um die Aufgabe zu übernehmen.</Text>
        ) : profiles.length > 0 ? (
          <View style={styles.roles}>
            {profiles.map((person) => (
              <Pressable key={person.id} accessibilityRole="button" disabled={busy}
                accessibilityState={{ selected: selected === person.id }}
                style={[styles.chip, selected === person.id && styles.selected]}
                onPress={() => setSelected(selected === person.id ? null : person.id)}>
                <Text style={styles.label}>Ich bin {person.name}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {!selected ? <OrdiloFormField label={mode === "rename" ? "Familienname" : "Vorname"}>
          <OrdiloFormInput
            accessibilityLabel={mode === "rename" ? "Familienname" : "Vorname"}
            maxLength={100}
            autoCapitalize="words"
            editable={!busy}
            value={name}
            onChangeText={setName}
          />
        </OrdiloFormField> : null}
        {mode === "person" ? (
          <View style={styles.roles}>
            {ROLE_CHIPS.map((option) => (
              <Pressable
                key={option}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ selected: role === option }}
                style={[styles.chip, role === option && styles.selected]}
                onPress={() => setRole(option === role ? "" : option)}
              >
                <Text style={styles.label}>{option}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </OrdiloFormBody>
      <OrdiloFormFooter
        error={error}
        primary={
          <OrdiloButton
            size="lg"
            disabled={busy}
            title={busy ? "Wird gespeichert …" : selected ? "Profil mit mir verbinden" : "Speichern"}
            onPress={() => void save()}
          />
        }
      />
      <ConfirmDialog
        contained
        visible={discard}
        title="Änderungen verwerfen?"
        message="Deine Eingaben gehen verloren."
        confirmLabel="Verwerfen"
        cancelLabel="Weiter bearbeiten"
        onCancel={() => setDiscard(false)}
        onConfirm={onClose}
      />
    </OrdiloFormSheet>
  );
}

const styles = StyleSheet.create({
  roles: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: radii.pill,
    backgroundColor: colors.sand,
  },
  selected: {
    backgroundColor: colors.washSage,
    borderColor: colors.harborBlue,
    borderWidth: 1,
  },
  label: { ...typography.title, color: colors.harborBlue },
});
