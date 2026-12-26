import { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet, TextInput, AppState } from "react-native";
import { Check, Circle } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { getSupabase } from "../lib/supabase";
import { secureStorage } from "../lib/secure-storage";
import { apiFetch, ApiError } from "../lib/api";
import { colors, spacing, radii, typography } from "../theme/tokens";
import { WeekClient, initial } from "../../../../packages/week-client/src";
import type { MobileWeek } from "../../../../packages/week-client/src/mobile";
import { euro, shift, shortDate, WeekError } from "../../../../src/lib/week/model";
import { parseFood, quantity } from "../../../../src/lib/week/food";

async function request(path: string, options?: RequestInit) {
  try {
    return await apiFetch(path, options);
  } catch (e) {
    if (!(e instanceof ApiError) || !e.status) throw e;
    const error = [401, 403].includes(e.status) ? "Keine Freigabe für diese Familienwoche." : e.message;
    return new Response(JSON.stringify({ error }), { status: e.status });
  }
}
function Action({
  name,
  press,
  active,
  disabled,
}: {
  name: string;
  press: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [s.action, active && s.selected, (pressed || disabled) && s.muted]}
    >
      <Text style={[s.actionText, active && s.white]}>{name}</Text>
    </Pressable>
  );
}
const tabs = ["Einkauf", "Plan", "Kochbuch", "Vorrat"] as const;
export function NativeWeek({ actor, family }: { actor: string; family: string }) {
  const ref = useRef<WeekClient<MobileWeek> | null>(null);
  const [state, render] = useState(initial<MobileWeek>);
  const [tab, select] = useState<(typeof tabs)[number]>("Einkauf");
  const [collect, batch] = useState(false);
  const [q, input] = useState("");
  const [error, warn] = useState("");
  const [recipe, open] = useState("");
  const [mine, filter] = useState(false);
  useEffect(() => {
    const db = getSupabase();
    const client = new WeekClient<MobileWeek>({
      actor,
      family,
      uuid: randomUUID,
      request,
      render,
      load: secureStorage.getItem,
      persist: (key, value) =>
        value === null ? secureStorage.removeItem(key) : secureStorage.setItem(key, value),
    });
    ref.current = client;
    void client.start();
    const reload = () => {
      if (AppState.currentState === "active") void client.refresh();
    };
    const listener = AppState.addEventListener("change", reload);
    const id = setInterval(reload, 45000);
    const channel = db.channel("week-" + family + "-" + actor);
    for (const table of ["week_versions", "calendar_events"]) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: "family_id=eq." + family },
        reload,
      );
    }
    channel.subscribe();
    return () => {
      client.dispose();
      ref.current = null;
      listener.remove();
      clearInterval(id);
      void db.removeChannel(channel);
    };
  }, [family, actor]);
  const { week: w, busy, pending } = state;
  const edit = (command: unknown) => ref.current?.change(command);
  const feedback = (
    <View style={s.row}>
      <Action
        name={pending.length ? "Synchronisieren (" + pending.length + ")" : "Aktualisieren"}
        disabled={busy}
        press={() => void ref.current?.refresh()}
      />
      <Text accessibilityLiveRegion="polite" style={s.copy}>
        {error || state.error || state.notice || (!w ? "Familienwoche wird geladen …" : "")}
      </Text>
    </View>
  );
  if (!w) return feedback;
  const list = w.cart.list.filter((item) => !mine || item.mine);
  const stock = tab === "Vorrat";
  async function add() {
    try {
      const item = parseFood(q);
      warn("");
      if (await edit({ type: stock ? "stock" : "add", items: [item] })) input("");
    } catch (e) {
      warn(e instanceof WeekError ? e.message : "Bitte prüfe die Menge.");
    }
  }
  return (
    <View style={s.container}>
      <View style={s.row}>
        <Action
          name="Vorige"
          disabled={busy || !!pending.length}
          press={() => void ref.current?.refresh(shift(w.start, -7))}
        />
        <Text style={s.head}>
          {shortDate(w.start)} – {shortDate(w.through)}
        </Text>
        <Action
          name="Nächste"
          disabled={busy || !!pending.length}
          press={() => void ref.current?.refresh(shift(w.start, 7))}
        />
      </View>
      <View style={s.row}>
        {tabs.map((t) => (
          <Action
            key={t}
            name={t}
            active={t === tab}
            press={() => {
              select(t);
              warn("");
            }}
          />
        ))}
      </View>
      {feedback}
      {(tab === "Einkauf" || stock) && (
        <View style={s.row}>
          <TextInput
            value={q}
            placeholder="z. B. 500 g Tomaten"
            accessibilityLabel={stock ? "Vorrat ergänzen" : "Einkauf ergänzen"}
            style={s.input}
            maxLength={110}
            editable={!busy}
            onChangeText={input}
            onSubmitEditing={() => void add()}
          />
          <Action
            name={stock ? "Einlagern" : "Auf die Liste"}
            disabled={busy || !q.trim()}
            press={() => void add()}
          />
        </View>
      )}
      {tab === "Einkauf" && (
        <>
          <Text style={s.head}>
            {list.length} offen · ca. {euro(w.cart.estimate)} insgesamt
          </Text>
          {!!w.cart.unknown && <Text style={s.copy}>Für {w.cart.unknown} Positionen fehlt der Preis.</Text>}
          <View style={s.row}>
            <Action name="Mein Einkauf" active={mine} press={() => filter(!mine)} />
            <Action
              name="Häkchen sammeln"
              active={collect}
              press={() => {
                batch(!collect);
                if (collect) void ref.current?.refresh();
              }}
            />
          </View>
          {collect && (
            <Text style={s.copy}>
              Du kannst mehrere Produkte abhaken. „Synchronisieren“ sendet sie zusammen. Bei Verbindung
              gleichen wir die Liste auch automatisch ab.
            </Text>
          )}
          {!list.length && (
            <Text style={s.copy}>
              {mine
                ? "Du hast gerade nichts übernommen."
                : "Alles besorgt. Hier erscheinen auch die Zutaten für euren Plan."}
            </Text>
          )}
          {list.map((i, n) => {
            const checked = pending.includes(i.ticket);
            const Icon = checked ? Check : Circle;
            return (
              <View key={i.ticket}>
                {list[n - 1]?.group !== i.group && <Text style={s.group}>{i.group}</Text>}
                <View style={[s.card, checked && s.checked]}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityLabel={quantity(i)}
                    accessibilityState={{ checked, disabled: busy }}
                    disabled={busy}
                    style={s.row}
                    onPress={() => void ref.current?.check(i.ticket, !collect)}
                  >
                    <Icon size={22} color={colors.harborBlue} />
                    <Text style={s.title}>{quantity(i)}</Text>
                  </Pressable>
                  <Text style={s.meta}>
                    {[i.owner, i.estimate !== null ? "ca. " + euro(i.estimate) : null, ...i.reasons]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                  {i.best && (
                    <Text style={s.copy}>
                      Angebot bei {i.best.store} · {euro(i.best.cost)}
                    </Text>
                  )}
                  {(!i.owner || i.mine) && (
                    <Action
                      name={i.mine ? "Freigeben" : "Übernehmen"}
                      disabled={busy || !!pending.length}
                      press={() => void edit({ type: "claim", keys: [i.key], release: i.mine })}
                    />
                  )}
                </View>
              </View>
            );
          })}
        </>
      )}
      {tab === "Plan" && (
        <>
          <View style={s.row}>
            <Action
              name="Woche planen"
              disabled={busy || w.through < w.today}
              press={() => void edit({ type: "fill" })}
            />
            <Action
              name={w.briefing ? "Mein Essensbriefing aus" : "Mein Essensbriefing an"}
              active={w.briefing}
              disabled={busy}
              press={() => void edit({ type: "briefing", enabled: !w.briefing })}
            />
          </View>
          {w.days.map((d, k) => (
            <View key={d.day} style={[s.card, d.day === w.today && s.today]}>
              <Text style={s.head}>
                {["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][k]} {shortDate(d.day)} ·{" "}
                {d.people ? d.people + " am Tisch" : "auswärts"}
              </Text>
              {d.away?.map((a) => (
                <Text key={a} style={s.copy}>
                  {a}
                </Text>
              ))}
              {d.schedule.map((e) => (
                <View key={e.id}>
                  <Text style={s.title}>
                    {e.start ?? "Ganztags"} · {e.title}
                  </Text>
                  {e.schoolPack && (
                    <Text style={s.copy}>
                      {[w.members.find((m) => m.id === e.attendees[0])?.name, ...(e.ride ? [] : e.schoolPack)]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  )}
                  {e.ride && (
                    <Text style={s.copy}>
                      {[
                        e.depart ? "Los um " + e.depart : null,
                        ...(["bring", "collect"] as const).map((f) => {
                          const id = e.ride?.[f];
                          const name = w.members.find((m) => m.id === id)?.name;
                          return name ? (f === "bring" ? "Bringt " : "Holt ") + name : null;
                        }),
                        ...e.ride.pack,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  )}
                </View>
              ))}
              {d.conflicts.map((c, i) => (
                <Text key={i} style={s.alert}>
                  {c}
                </Text>
              ))}
              {!d.meals.length && <Text style={s.meta}>Kein Essen geplant</Text>}
              {d.meals.map((m) => (
                <View key={m.slot}>
                  <Text style={s.title}>
                    {m.slot} · {m.title}
                  </Text>
                  <Text style={s.copy}>
                    {m.cooked
                      ? "Gekocht"
                      : m.leftFrom
                        ? "Reste vom " + shortDate(m.leftFrom)
                        : m.minutes + " Min. · " + (m.people + m.extra) + " Portionen"}
                  </Text>
                  {m.blocked && <Text style={s.alert}>Bitte prüfen · {m.blocked}</Text>}
                  <View style={s.row}>
                    <Action
                      name="Rezept"
                      press={() => {
                        open(m.recipe);
                        select("Kochbuch");
                      }}
                    />
                    {!m.cooked && d.day >= w.today && (
                      <>
                        <Action
                          name={m.fixed ? "Lösen" : "Fixieren"}
                          disabled={busy}
                          press={() => void edit({ type: "lock", day: d.day, slot: m.slot })}
                        />
                        {!m.fixed && (
                          <Action
                            name="Tauschen"
                            disabled={busy}
                            press={() => void edit({ type: "swap", day: d.day, slot: m.slot })}
                          />
                        )}
                        {d.day === w.today && !m.blocked && (
                          <Action
                            name="Gekocht"
                            disabled={busy}
                            press={() => void edit({ type: "cook", day: d.day, slot: m.slot })}
                          />
                        )}
                      </>
                    )}
                  </View>
                </View>
              ))}
            </View>
          ))}
          <Text style={s.head}>Familienverlauf</Text>
          {w.changes.map((c, i) => (
            <Text style={s.copy} key={i}>
              {shortDate(c.day)} {c.by} · {c.description}
            </Text>
          ))}
        </>
      )}
      {tab === "Kochbuch" && (
        <>
          {recipe && <Action name="Alle Rezepte" press={() => open("")} />}
          {w.recipes
            .filter((r) => !recipe || r.id === recipe)
            .map((r) => (
              <View key={r.id} style={s.card}>
                <Text style={s.title}>{r.title}</Text>
                <Text style={s.meta}>
                  {r.minutes} Min. · {r.servings} Portionen
                </Text>
                {!!r.blocked && <Text style={s.alert}>Bitte prüfen · {r.blocked}</Text>}
                {recipe ? (
                  <>
                    <Text style={s.copy}>{r.ingredients.map(quantity).join(" · ")}</Text>
                    {r.steps.map((t, i) => (
                      <Text style={s.copy} key={i}>
                        {i + 1}. {t}
                      </Text>
                    ))}
                    <View style={s.row}>
                      {(["gern", "meiden"] as const).map((rating) => (
                        <Action
                          key={rating}
                          name={rating === "gern" ? "Gern wieder" : "Seltener"}
                          disabled={busy}
                          press={() =>
                            void edit({ type: "review", value: { recipe: r.id, rating, note: "" } })
                          }
                        />
                      ))}
                    </View>
                  </>
                ) : (
                  <Action name="Anleitung" press={() => open(r.id)} />
                )}
              </View>
            ))}
        </>
      )}
      {stock && (
        <>
          <Text style={s.head}>Erfasste Ausgaben</Text>
          <Text style={s.copy}>
            {euro(w.spentWeek)} diese Woche · {euro(w.spentMonth)} im Monat {w.month.slice(5, 7)}/
            {w.month.slice(0, 4)}
          </Text>
          {!w.pantry.length && <Text style={s.meta}>Noch keine Vorräte erfasst.</Text>}
          {w.pantry.map((i) => (
            <View key={i.id} style={s.card}>
              <Text style={s.title}>{quantity(i)}</Text>
              {i.expires && (
                <Text style={i.expires < w.today ? s.alert : s.meta}>Haltbar bis {shortDate(i.expires)}</Text>
              )}
              <Action
                name="Aufgebraucht"
                disabled={busy}
                press={() => void edit({ type: "adjust", id: i.id, amount: 0 })}
              />
            </View>
          ))}
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  container: { gap: spacing.md, paddingBottom: spacing["2xl"] },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing.sm, minHeight: 44 },
  title: { ...typography.headline, color: colors.graphite, flexShrink: 1 },
  head: { ...typography.display, color: colors.graphite },
  group: { ...typography.headline, color: colors.harborBlue, marginBottom: spacing.sm },
  copy: { ...typography.body, color: colors.graphite, flexShrink: 1 },
  meta: { ...typography.timestamp, color: colors.mistDark },
  alert: { ...typography.title, color: colors.destructive },
  card: { padding: spacing.md, gap: spacing.sm, borderRadius: radii.md, backgroundColor: colors.sand },
  today: { backgroundColor: colors.washApricot },
  checked: { backgroundColor: colors.washSage },
  action: {
    borderRadius: radii.sm,
    paddingHorizontal: 12,
    minHeight: 44,
    backgroundColor: colors.washBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  actionText: { ...typography.title, color: colors.harborBlue },
  selected: { backgroundColor: colors.harborBlue },
  white: { color: colors.warmWhite },
  muted: { opacity: 0.65 },
  input: {
    minHeight: 48,
    minWidth: 160,
    flex: 1,
    borderRadius: radii.sm,
    padding: 12,
    ...typography.body,
    backgroundColor: colors.sandLight,
    color: colors.graphite,
  },
});
