import { useEffect, useRef, useState } from "react";
import { savedTarget, type SavedTarget } from "@/src/lib/letter-plan";
import { getDocumentNextStep } from "@ordilo/document-contract";
import { useRouter } from "expo-router";

import { OrdiloButton } from "@/src/components/ui";
import { useFamily } from "@/src/lib/family-context";
import { recordFirstValueEvent } from "@/src/lib/first-value";

export function DocumentNextStep({
  documentId,
  title,
  eventsCreated,
  tasksKept,
  variant = "primary",
}: {
  documentId: string;
  title: string;
  eventsCreated: number;
  tasksKept: number;
  variant?: "primary" | "outline";
}) {
  const router = useRouter();
  const { family } = useFamily();
  const next = getDocumentNextStep({ eventsCreated, tasksKept });

  const key = `${family?.id}:${documentId}:${next.kind}`;
  const [result, setResult] = useState<{ key: string; item: SavedTarget | null } | null>(null);
  const target = result?.key === key ? result.item : null;
  const pending = useRef<Promise<SavedTarget | null> | null>(null);
  const familyId = family?.id;
  useEffect(() => {
    if (!familyId || next.kind === "question") return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const lookup = savedTarget(familyId, documentId, next.kind === "calendar", controller.signal)
      .catch(() => null).finally(() => clearTimeout(timeout));
    pending.current = lookup;
    void lookup.then((item) => {
      if (pending.current === lookup) setResult({ key, item });
    });
    return () => { controller.abort(); pending.current = null; };
  }, [documentId, familyId, key, next.kind]);

  return (
    <OrdiloButton
      title={target?.label ?? next.label}
      size="lg"
      variant={variant}
      onPress={async () => {
        if (family) {
          void recordFirstValueEvent(family.id, {
            name: "document_next_step_selected",
            documentId,
            destination: next.kind,
          });
        }
        if (next.kind === "question") {
          router.replace({
            pathname: "/suche",
            params: { q: `Was ist in „${title}“ wichtig? Bitte zeig mir die Fundstelle.` },
          });
        } else {
          const lookup = pending.current;
          const item = target ?? await lookup;
          if (lookup !== pending.current) return;
          router.replace({
            pathname: "/(tabs)/plan",
            params: {
              tab: next.kind === "calendar" ? "calendar" : "list",
              ...(item && { [item.kind]: item.id, saved: "1" }),
            },
          });
        }
      }}
    />
  );
}
