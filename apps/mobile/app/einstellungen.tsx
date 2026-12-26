import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useFocusEffect, useRouter } from "expo-router";
import {
  AlarmClock,
  ArrowLeftRight,
  Bell,
  ChevronRight,
  Download,
  EyeOff,
  FileCheck,
  FileText,
  Gem,
  LogOut,
  Mail,
  Scale,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  WifiOff,
} from "lucide-react-native";
import { useCallback, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  DetailTopBar,
  OrdiloButton,
  Screen,
  ScreenHeader,
  SpringPressable,
} from "@/src/components/ui";
import { ConfirmDialog } from "@/src/components/confirm-dialog";
import {
  deleteFamilyAccount,
  shareAccountDataExport,
} from "@/src/lib/account";
import { connectionListSchema, connectionPermission, whatsappAccess, type Connection, type Scope } from "../../../packages/action-contract/src/connections";
import { apiJson, getApiUrl } from "@/src/lib/api";
import { useAiConsent } from "@/src/lib/ai-consent-context";
import { useAppLock } from "@/src/lib/app-lock";
import { useBilling } from "@/src/lib/billing";
import { ACCOUNT_DELETION_SUBSCRIPTION_NOTICE } from "@/src/lib/subscription-disclosure";
import { connectPhone, disconnectPhone } from "@/src/lib/iphone-calendar";
import { useFamily } from "@/src/lib/family-context";
import { haptics } from "@/src/lib/haptics";
import {
  clearStoredPushToken,
  enablePushNotifications,
  getPushPermission,
  isPushRegistered,
  loadNotificationPreferences,
  setNotificationPreference,
  type NotificationCategory,
  type NotificationPreferences,
  type PushPermissionState,
} from "@/src/lib/notifications";
import { useSession } from "@/src/lib/session";
import { colors, radii, spacing, typography } from "@/src/theme/tokens";

/**
 * App-Einstellungen (Agent D scope): Sicherheit (biometrische Sperre,
 * App-Wechsler-Schutz), Mitteilungen, Rechtliches, Konto und die DSGVO-
 * Löschung von Familie & Konto. Familien-Fachsettings (Name, Inbound-
 * Adresse, Kalenderfeed) bleiben bei Agent C unter Familie/Einstellungen.
 */
export default function EinstellungenScreen() {
  const router = useRouter();
  const { session, signOut } = useSession();
  const { family } = useFamily();
  const { enabled: billingEnabled, isPlus, managementUrl } = useBilling();
  const { status: aiConsent, reviewAiConsent } = useAiConsent();
  const {
    settings,
    biometry,
    hydrated,
    setAppLockEnabled,
    setPrivacyShieldEnabled,
  } = useAppLock();

  const [pushState, setPushState] = useState<PushPermissionState | null>(null);
  const [pushRegistered, setPushRegistered] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [categoryPrefs, setCategoryPrefs] =
    useState<NotificationPreferences | null>(null);
  const [categoryBusy, setCategoryBusy] = useState<NotificationCategory | null>(
    null,
  );

  // Re-read on focus: the user may have just come back from the iOS
  // system settings, where they changed the permission behind our back.
  useFocusEffect(
    useCallback(() => {
      void getPushPermission().then(setPushState);
      void isPushRegistered().then(setPushRegistered).catch(() => setPushRegistered(false));
      if (family) {
        void loadNotificationPreferences(family.id)
          .then(setCategoryPrefs)
          .catch(() => setCategoryPrefs(null));
      }
    }, [family]),
  );

  // Optimistic toggle; a failed write snaps the switch back.
  async function handleCategoryToggle(
    category: NotificationCategory,
    enabled: boolean,
  ) {
    if (!family || categoryBusy) return;
    const previous = categoryPrefs;
    setCategoryBusy(category);
    setCategoryPrefs((current) =>
      current ? { ...current, [category]: enabled } : current,
    );
    try {
      await setNotificationPreference({ familyId: family.id, category, enabled });
    } catch (error) {
      setCategoryPrefs(previous);
      haptics.warning();
      Alert.alert(
        "Nicht gespeichert",
        error instanceof Error
          ? error.message
          : "Deine Auswahl konnte nicht gespeichert werden. Bitte versuch es nochmal.",
      );
    } finally {
      setCategoryBusy(null);
    }
  }

  async function handlePushToggle(enable: boolean) {
    if (pushBusy) return;
    if (enable) {
      setPushBusy(true);
      const result = await enablePushNotifications();
      setPushState(result.state);
      setPushRegistered(Boolean(result.token));
      setPushBusy(false);
      if (result.state === "granted" && result.token) {
        haptics.success();
      } else if (result.state === "granted") {
        Alert.alert("Noch nicht eingerichtet", "Die Erlaubnis ist da, aber die Verbindung zu Ordilo fehlt noch. Bitte versuch es gleich nochmal.");
      } else if (result.state === "blocked") {
        haptics.warning();
        Alert.alert(
          "Mitteilungen sind blockiert",
          "iOS hat die Mitteilungen für Ordilo ausgeschaltet. Du kannst sie in den iPhone-Einstellungen wieder erlauben.",
          [
            { text: "Abbrechen", style: "cancel" },
            {
              text: "Einstellungen öffnen",
              onPress: () => void Linking.openSettings(),
            },
          ],
        );
      }
      return;
    }
    // iOS permissions can only be revoked in the system settings.
    Alert.alert(
      "Mitteilungen ausschalten",
      "Das geht in den iPhone-Einstellungen unter „Mitteilungen“ → „Ordilo“.",
      [
        { text: "Später", style: "cancel" },
        {
          text: "Einstellungen öffnen",
          onPress: () => void Linking.openSettings(),
        },
      ],
    );
    // The switch snaps back on focus via the fresh permission read.
  }

  async function openLegal(
    path: "/datenschutz" | "/impressum" | "/nutzungsbedingungen",
  ) {
    try {
      await WebBrowser.openBrowserAsync(`${getApiUrl()}${path}`);
    } catch {
      haptics.warning();
    }
  }

  async function openSubscription() {
    if (!isPlus) {
      router.push("/paywall");
      return;
    }
    if (!managementUrl) {
      Alert.alert(
        "Abo verwalten",
        "Öffne die Abo-Einstellungen in deinem App Store.",
      );
      return;
    }
    try {
      await Linking.openURL(managementUrl);
    } catch {
      haptics.warning();
    }
  }

  async function handleDataExport() {
    if (exportBusy) return;
    setExportBusy(true);
    try {
      await shareAccountDataExport();
      haptics.success();
    } catch (error) {
      haptics.error();
      Alert.alert(
        "Export nicht möglich",
        error instanceof Error
          ? error.message
          : "Deine Daten konnten nicht exportiert werden. Bitte versuch es erneut.",
      );
    } finally {
      setExportBusy(false);
    }
  }

  function handleSignOut() {
    setSignOutOpen(true);
  }

  function confirmSignOut() {
    setSignOutOpen(false);
    // The push token belongs to this account — do not leave it
    // behind for the next login on this device.
    void clearStoredPushToken();
    void signOut();
  }

  return (
    <Screen>
      <DetailTopBar onBack={() => router.back()} />
      <ScreenHeader
        subtitle="Schutz und Konto auf diesem Gerät"
        title="Einstellungen"
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {billingEnabled ? (
          <SettingsSection title="Ordilo Plus">
            <SettingsLinkRow
              description={
                isPlus
                  ? "Für eure ganze Familie aktiv"
                  : "Live-Sprache und alle Plus-Funktionen"
              }
              icon={<Gem color={colors.harborBlue} size={20} strokeWidth={1.75} />}
              onPress={() => void openSubscription()}
              title={isPlus ? "Abo verwalten" : "Ordilo Plus ansehen"}
            />
          </SettingsSection>
        ) : null}
        <SettingsSection title="Sicherheit">
          <SettingsToggleRow
            description={
              biometry.available
                ? `Ordilo öffnet sich erst nach dem Entsperren mit ${biometry.label}.`
                : "Auf diesem Gerät ist keine Biometrie eingerichtet."
            }
            disabled={!hydrated || !biometry.available}
            icon={<ScanFace color={colors.harborBlue} size={20} strokeWidth={1.75} />}
            onToggle={(value) => void setAppLockEnabled(value)}
            title="App-Sperre"
            value={settings.appLockEnabled}
          />
          <SettingsDivider />
          <SettingsToggleRow
            description="Im App-Wechsler zeigt Ordilo nur das Logo statt eurer Inhalte."
            disabled={!hydrated}
            icon={<EyeOff color={colors.harborBlue} size={20} strokeWidth={1.75} />}
            onToggle={(value) => void setPrivacyShieldEnabled(value)}
            title="Inhalte verbergen"
            value={settings.privacyShieldEnabled}
          />
        </SettingsSection>

        <SettingsSection
          footer="Ordilo meldet sich nur für das, was ihr auswählt."
          title="Mitteilungen"
        >
          <SettingsToggleRow
            description={
              pushState === "granted"
                ? pushRegistered ? "Aufgaben, Termine und neue Dokumente. Nachts von 20 bis 8 Uhr bleibt Ordilo still." : "Noch nicht verbunden. Tippe zum erneuten Einrichten."
                : pushState === "blocked"
                  ? "In den iPhone-Einstellungen blockiert."
                  : "Zum Beispiel wenn jemand aus deiner Familie etwas teilt."
            }
            disabled={pushState === null || pushBusy}
            icon={<Bell color={colors.harborBlue} size={20} strokeWidth={1.75} />}
            onToggle={(value) => void handlePushToggle(value)}
            title="Mitteilungen"
            value={pushState === "granted" && pushRegistered}
          />
          {family && categoryPrefs
            ? NOTIFICATION_CATEGORY_ROWS.map((row) => (
                <View key={row.category}>
                  <SettingsDivider />
                  <SettingsToggleRow
                    description={row.description}
                    disabled={categoryBusy !== null}
                    icon={row.icon}
                    onToggle={(value) =>
                      void handleCategoryToggle(row.category, value)
                    }
                    title={row.title}
                    value={categoryPrefs[row.category]}
                  />
                </View>
              ))
            : null}
        </SettingsSection>

        <SettingsSection title="Offline und Hilfe">
          <SettingsLinkRow
            description="Dokumente, die du auch ohne Internet öffnen kannst"
            icon={<WifiOff color={colors.harborBlue} size={20} strokeWidth={1.75} />}
            onPress={() => router.push("/offline")}
            title="Meine Offline-Kopien"
          />
          <SettingsDivider />
          <SettingsLinkRow
            description="Sieh an einem Beispiel, wie Ordilo hilft"
            icon={<Sparkles color={colors.harborBlue} size={20} strokeWidth={1.75} />}
            onPress={() => router.push("/beispiel")}
            title="Ordilo mit Beispiel ausprobieren"
          />
        </SettingsSection>

        <SettingsSection title="Rechtliches">
          <SettingsLinkRow
            description={
              aiConsent === "granted"
                ? "Zugestimmt — tippe, um die Entscheidung zu ändern"
                : aiConsent === "declined"
                  ? "Abgelehnt — Scannen, Fragen und Sprache pausieren"
                  : "Noch nicht entschieden"
            }
            icon={<ShieldCheck color={colors.harborBlue} size={20} strokeWidth={1.75} />}
            onPress={reviewAiConsent}
            title="KI-Verarbeitung"
          />
          <SettingsDivider />
          <SettingsLinkRow
            icon={<FileText color={colors.harborBlue} size={20} strokeWidth={1.75} />}
            onPress={() => void openLegal("/datenschutz")}
            title="Datenschutzerklärung"
          />
          <SettingsDivider />
          <SettingsLinkRow
            icon={<Scale color={colors.harborBlue} size={20} strokeWidth={1.75} />}
            onPress={() => void openLegal("/nutzungsbedingungen")}
            title="Nutzungsbedingungen"
          />
          <SettingsDivider />
          <SettingsLinkRow
            icon={<Scale color={colors.harborBlue} size={20} strokeWidth={1.75} />}
            onPress={() => void openLegal("/impressum")}
            title="Impressum"
          />
        </SettingsSection>

        {family && <Connections key={family.id} familyId={family.id} />}
        <SettingsSection title="Konto">
          <View style={styles.accountRow}>
            <View style={styles.rowIcon}>
              <Mail color={colors.harborBlue} size={20} strokeWidth={1.75} />
            </View>
            <View style={styles.rowText}>
              <Text style={[typography.title, styles.rowTitle]}>
                Angemeldet
              </Text>
              <Text style={[typography.timestamp, styles.rowDescription]}>
                {session?.user.email ?? "…"}
              </Text>
            </View>
          </View>
          <SettingsDivider />
          <SettingsLinkRow
            description="Als JSON-Datei, ohne Originaldateien"
            disabled={exportBusy}
            icon={
              exportBusy ? (
                <ActivityIndicator color={colors.harborBlue} size="small" />
              ) : (
                <Download
                  color={colors.harborBlue}
                  size={20}
                  strokeWidth={1.75}
                />
              )
            }
            onPress={() => void handleDataExport()}
            title={exportBusy ? "Daten werden vorbereitet …" : "Meine Daten exportieren"}
          />
          <SettingsDivider />
          <SettingsLinkRow
            icon={<LogOut color={colors.mistDark} size={20} strokeWidth={1.75} />}
            onPress={handleSignOut}
            title="Abmelden"
          />
        </SettingsSection>

        {family ? (
          <DeleteZone
            familyName={family.name}
            isOwner={family.isOwner}
            onDeleted={() => void signOut()}
          />
        ) : null}

        <Text style={[typography.label, styles.versionNote]}>
          Ordilo — die wichtigen Dinge deiner Familie. An einem Ort.
        </Text>
      </ScrollView>
      <ConfirmDialog
        cancelLabel="Abbrechen"
        confirmLabel="Abmelden"
        message="Du kannst dich jederzeit wieder anmelden."
        onCancel={() => setSignOutOpen(false)}
        onConfirm={confirmSignOut}
        title="Abmelden?"
        visible={signOutOpen}
      />
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Danger zone
// ---------------------------------------------------------------------------

/**
 * DSGVO-Löschung. Owners löschen die ganze Familie inklusive aller Daten;
 * eingeladene Mitglieder löschen nur ihr Konto und ihren Zugang (die
 * Route DELETE /api/me entscheidet das serverseitig anhand der Rolle).
 * Wie im Web: exakte Eingabe des Familiennamens als Bestätigung.
 */
function DeleteZone({
  familyName,
  isOwner,
  onDeleted,
}: {
  familyName: string;
  isOwner: boolean;
  onDeleted: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canDelete =
    confirmName.trim() === familyName && familyName !== "" && !isDeleting;

  async function handleDelete() {
    if (!canDelete) return;
    setError(null);
    setIsDeleting(true);
    try {
      await deleteFamilyAccount(confirmName.trim());
      // The push token belonged to the deleted account — drop it before
      // the local session disappears.
      void clearStoredPushToken();
      haptics.success();
      Alert.alert(
        isOwner ? "Familie gelöscht" : "Konto gelöscht",
        "Alle Daten wurden entfernt. Pass gut auf dich auf.",
        [{ text: "OK", onPress: onDeleted }],
      );
    } catch (deleteError) {
      haptics.error();
      setIsDeleting(false);
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Das hat nicht geklappt. Bitte versuch's nochmal.",
      );
    }
  }

  return (
    <View style={styles.dangerCard}>
      <View style={styles.dangerHeader}>
        <Trash2 color={colors.destructive} size={20} strokeWidth={1.75} />
        <Text style={[typography.title, styles.dangerTitle]}>
          {isOwner ? "Familie und Konto löschen" : "Konto löschen"}
        </Text>
      </View>
      <Text style={[typography.timestamp, styles.dangerText]}>
        {isOwner
          ? "Dabei werden alle Dokumente, Aufgaben, Familienmitglieder und dein Konto endgültig gelöscht. Das kann nicht rückgängig gemacht werden."
          : "Dein Konto und dein Zugang werden endgültig gelöscht. Die Dokumente der Familie bleiben bei den anderen."}
      </Text>
      <Text style={[typography.timestamp, styles.dangerText]}>
        {ACCOUNT_DELETION_SUBSCRIPTION_NOTICE}
      </Text>

      {confirming ? (
        <View style={styles.dangerForm}>
          <Text style={[typography.label, styles.dangerLabel]}>
            Gib zur Bestätigung „{familyName}“ ein
          </Text>
          <TextInput
            accessibilityLabel="Familienname zur Bestätigung"
            autoCapitalize="words"
            autoCorrect={false}
            onChangeText={(value) => {
              setConfirmName(value);
              if (error) setError(null);
            }}
            placeholder={familyName}
            placeholderTextColor={colors.mist}
            style={styles.dangerInput}
            value={confirmName}
          />
          {error ? (
            <Text accessibilityRole="alert" style={styles.dangerError}>
              {error}
            </Text>
          ) : null}
          <View style={styles.dangerActions}>
            {isDeleting ? (
              <ActivityIndicator color={colors.destructive} />
            ) : (
              <OrdiloButton
                disabled={!canDelete}
                onPress={() => void handleDelete()}
                title="Endgültig löschen"
                variant="destructive"
              />
            )}
            <OrdiloButton
              onPress={() => {
                setConfirming(false);
                setConfirmName("");
                setError(null);
              }}
              title="Abbrechen"
              variant="ghost"
            />
          </View>
        </View>
      ) : (
        <View style={styles.dangerTrigger}>
          <OrdiloButton
            onPress={() => {
              haptics.warning();
              setConfirming(true);
            }}
            title={isOwner ? "Familie löschen …" : "Konto löschen …"}
            variant="outline"
          />
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Rows and sections
// ---------------------------------------------------------------------------

/**
 * The four notification categories of public.notification_preferences
 * (migration 0083), in the order a family thinks about them.
 */
const NOTIFICATION_CATEGORY_ROWS: {
  category: NotificationCategory;
  title: string;
  description: string;
  icon: ReactNode;
}[] = [
  {
    category: "deadlines",
    title: "Fristen",
    description: "Wenn eine Frist nah ist oder etwas überfällig wird.",
    icon: <AlarmClock color={colors.harborBlue} size={20} strokeWidth={1.75} />,
  },
  {
    category: "handoffs",
    title: "Übergaben",
    description: "Wenn dir jemand aus der Familie etwas übergibt.",
    icon: <ArrowLeftRight color={colors.harborBlue} size={20} strokeWidth={1.75} />,
  },
  {
    category: "processing",
    title: "Verarbeitung",
    description: "Wenn Ordilo ein Dokument fertig gelesen hat.",
    icon: <FileCheck color={colors.harborBlue} size={20} strokeWidth={1.75} />,
  },
  {
    category: "family",
    title: "Familie",
    description: "Wenn jemand dazukommt oder etwas mit euch teilt.",
    icon: <Users color={colors.harborBlue} size={20} strokeWidth={1.75} />,
  },
];

function Connections({ familyId }: { familyId: string }) {
  const [items, setItems] = useState<Connection[]>();
  const [enabled, setEnabled] = useState(false);
  async function connect() {
    setBusy(true);
    try {
      const { url } = await apiJson<{ url: string }>("/api/whatsapp/link", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ familyId }),
      });
      if (!url.startsWith("https://wa.me/")) throw new Error();
      await Linking.openURL(url);
    } catch {
      Alert.alert("WhatsApp konnte nicht geöffnet werden.");
    } finally {
      setBusy(false);
    }
  }
  const [busy, setBusy] = useState(false);
  async function load(id?: string, scopes?: Scope[]) {
    setBusy(true);
    try {
      const response = connectionListSchema.parse(await apiJson<unknown>(
        id ? "/api/connections" : "/api/connections?familyId=" + encodeURIComponent(familyId),
        id ? {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ familyId, id, operation: scopes ? "allow" : "revoke", scopes }),
        } : {},
      ));
      setEnabled(Boolean(response.whatsappEnabled));
      setItems(response.connections);
    } catch {
      Alert.alert("Das hat nicht geklappt", "Bitte lade die Liste neu.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <SettingsSection title="Verbindungen">
      <SettingsLinkRow
        icon={<ArrowLeftRight color={colors.harborBlue} size={20} />}
        title={items ? "Aktualisieren" : "Verbindungen anzeigen"}
        description={items?.length === 0 ? "Du hast noch keine Verbindung." : "Zugriff auf eure Familiendaten verwalten"}
        disabled={busy}
        onPress={() => void load()}
      />
      {enabled && <SettingsLinkRow icon={<ArrowLeftRight color={colors.harborBlue} size={20} />}
        title="WhatsApp verbinden" disabled={busy} onPress={() => void connect()}
        description={whatsappAccess.link} />}
      {items?.map(item => (
        <Permissions key={item.id + item.grants.join()} item={item} busy={busy} save={load} />
      ))}
    </SettingsSection>
  );
}

function Permissions({ item, busy, save }: {
  item: Connection; busy: boolean; save: (id: string, scopes?: Scope[]) => Promise<void>;
}) {
  const [checked, setChecked] = useState(item.grants);
  const unchanged = checked.length === item.grants.length && checked.every(s => item.grants.includes(s));
  return (
    <View>
      <SettingsDivider />
      <View style={styles.row}>
        <View style={styles.rowText}>
          <Text style={[typography.title, styles.rowTitle]}>{item.channel === "whatsapp" ? "WhatsApp" : "MCP"} · {item.label}</Text>
          <Text style={[typography.timestamp, styles.rowDescription]}>
            {item.active ? "Verbunden" : "Gib nur Dienste frei, die du selbst angefragt hast."}
          </Text>
        </View>
      </View>
      {item.requested.map(scope => (
        <SettingsToggleRow key={scope} disabled={busy} value={checked.includes(scope)}
          icon={<ShieldCheck color={colors.harborBlue} size={20} />}
          {...connectionPermission(item.channel, scope)}
          onToggle={on => setChecked(on ? [...checked, scope] : checked.filter(s => s !== scope))}
        />
      ))}
      {item.channel === "whatsapp" && (
        <Text style={[typography.timestamp, styles.rowDescription]}>{whatsappAccess.stop}</Text>
      )}
      {Platform.OS === "ios" && item.active && item.channel === "whatsapp" && item.grants.includes("tasks.read") &&
        <PhoneSettings binding={item.id} disabled={busy} />}
      <SettingsLinkRow title={item.active ? "Speichern" : "Freigeben"}
        disabled={busy || !checked.length || unchanged} icon={<ShieldCheck color={colors.harborBlue} size={20} />}
        onPress={() => void save(item.id, checked)} />
      <SettingsLinkRow title={item.active ? "Trennen" : "Ablehnen"}
        disabled={busy} icon={<Trash2 color={colors.harborBlue} size={20} />}
        onPress={() => void save(item.id)} />
    </View>
  );
}

function PhoneSettings({ binding, disabled }: { binding: string; disabled: boolean }) {
  const { session } = useSession();
  const { family } = useFamily();
  const [busy, setBusy] = useState(false);
  async function change(share: boolean) {
    if (!session || !family || busy) return;
    setBusy(true);
    try {
      if (share) {
        if (await connectPhone(session.user.id, family.id, binding))
          Alert.alert("Kalender verbunden", "Frag in WhatsApp zum Beispiel „Was steht morgen im iPhone-Kalender?“");
      } else {
        await disconnectPhone(session.user.id, family.id, binding);
        Alert.alert("Kalender getrennt", "Die Kalenderkopie in Ordilo ist gelöscht.");
      }
    } catch {
      Alert.alert("Änderung fehlgeschlagen", "Prüfe deine Verbindung und die Kalenderfreigabe. Die bisherige Freigabe kann noch aktiv sein.");
    } finally { setBusy(false); }
  }
  return <>
    <SettingsLinkRow title="iPhone-Kalender auswählen" disabled={disabled || busy}
      description="Nur Titel und Zeiten aus einem Kalender für private WhatsApp-Antworten. Ordilo aktualisiert beim Öffnen die nächsten 7 Tage und löscht die Kopie nach 5 Tagen ohne Aktualisierung."
      icon={<AlarmClock color={colors.harborBlue} size={20} />} onPress={() => void change(true)} />
    <SettingsLinkRow title="Kalenderkopie löschen und Teilen beenden" disabled={disabled || busy}
      icon={<Trash2 color={colors.harborBlue} size={20} />} onPress={() => void change(false)} />
  </>;
}

function SettingsSection({
  children,
  footer,
  title,
}: {
  children: ReactNode;
  /** Quiet helper line under the card. */
  footer?: string;
  title: string;
}) {
  return (
    <View style={styles.section}>
      <Text style={[typography.label, styles.sectionTitle]}>{title}</Text>
      <View style={styles.sectionCard}>{children}</View>
      {footer ? (
        <Text style={[typography.timestamp, styles.sectionFooter]}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

function SettingsDivider() {
  return <View style={styles.divider} />;
}

function SettingsToggleRow({
  description,
  disabled = false,
  icon,
  onToggle,
  title,
  value,
}: {
  description: string;
  disabled?: boolean;
  icon: ReactNode;
  onToggle: (value: boolean) => void;
  title: string;
  value: boolean;
}) {
  return (
    <View style={[styles.row, disabled && styles.rowDisabled]}>
      <View style={styles.rowIcon}>{icon}</View>
      <View style={styles.rowText}>
        <Text style={[typography.title, styles.rowTitle]}>{title}</Text>
        <Text style={[typography.timestamp, styles.rowDescription]}>
          {description}
        </Text>
      </View>
      <Switch
        accessibilityLabel={title}
        disabled={disabled}
        ios_backgroundColor={colors.mistLight}
        onValueChange={(next) => {
          haptics.selection();
          onToggle(next);
        }}
        thumbColor={colors.warmWhite}
        trackColor={{ false: colors.mistLight, true: colors.harborBlue }}
        value={value}
      />
    </View>
  );
}

function SettingsLinkRow({
  description,
  disabled = false,
  icon,
  onPress,
  title,
}: {
  description?: string;
  disabled?: boolean;
  icon: ReactNode;
  onPress: () => void;
  title: string;
}) {
  return (
    <SpringPressable
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      style={[styles.row, disabled && styles.rowDisabled]}
    >
      <View style={styles.rowIcon}>{icon}</View>
      <View style={styles.rowText}>
        <Text style={[typography.title, styles.rowTitle]}>{title}</Text>
        {description ? (
          <Text style={[typography.timestamp, styles.rowDescription]}>
            {description}
          </Text>
        ) : null}
      </View>
      <ChevronRight color={colors.mist} size={18} strokeWidth={2} />
    </SpringPressable>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    gap: spacing.lg,
    paddingBottom: spacing["2xl"],
    paddingTop: spacing.md,
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.mistDark,
    paddingHorizontal: spacing.xs,
  },
  sectionFooter: {
    color: colors.mistDark,
    paddingHorizontal: spacing.xs,
  },
  sectionCard: {
    backgroundColor: colors.sand,
    borderColor: colors.mistLight,
    borderRadius: radii.sm,
    borderWidth: 1,
    overflow: "hidden",
  },
  row: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 56,
    padding: 12,
  },
  rowDisabled: {
    opacity: 0.55,
  },
  rowIcon: {
    alignItems: "center",
    backgroundColor: colors.sandLight,
    borderRadius: radii.base,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    color: colors.graphite,
  },
  rowDescription: {
    color: colors.mistDark,
  },
  divider: {
    backgroundColor: colors.mistLight,
    height: StyleSheet.hairlineWidth,
    marginLeft: 64,
  },
  accountRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    minHeight: 56,
    padding: 12,
  },
  dangerCard: {
    backgroundColor: colors.destructiveBackground,
    borderColor: colors.destructive,
    borderRadius: radii.sm,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  dangerHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.sm,
  },
  dangerTitle: {
    color: colors.destructive,
  },
  dangerText: {
    color: colors.graphite,
    lineHeight: 20,
  },
  dangerForm: {
    gap: spacing.sm,
  },
  dangerLabel: {
    color: colors.graphite,
  },
  dangerInput: {
    backgroundColor: colors.warmWhite,
    borderColor: colors.mistLight,
    borderRadius: radii.base,
    borderWidth: 1,
    color: colors.graphite,
    fontFamily: typography.body.fontFamily,
    fontSize: typography.body.fontSize,
    height: 44,
    paddingHorizontal: 12,
  },
  dangerError: {
    color: colors.destructive,
    fontFamily: typography.timestamp.fontFamily,
    fontSize: typography.timestamp.fontSize,
  },
  // Left-aligned like the text above them, so the destructive step reads
  // as part of the card rather than a floating toolbar.
  dangerTrigger: {
    alignItems: "flex-start",
  },
  dangerActions: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.md,
    justifyContent: "flex-start",
    minHeight: 36,
  },
  versionNote: {
    color: colors.mist,
    marginTop: spacing.sm,
    textAlign: "center",
  },
});
