import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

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
  mode,
  family,
  onClose,
  onSaved,
}: {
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

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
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
        <OrdiloFormField label={mode === "rename" ? "Familienname" : "Vorname"}>
          <OrdiloFormInput
            accessibilityLabel={mode === "rename" ? "Familienname" : "Vorname"}
            maxLength={100}
            autoCapitalize="words"
            editable={!busy}
            value={name}
            onChangeText={setName}
          />
        </OrdiloFormField>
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
            title={busy ? "Wird gespeichert …" : "Speichern"}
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
