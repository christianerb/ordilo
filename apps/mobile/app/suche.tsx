import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { randomUUID } from "expo-crypto";
import {
  ChevronDown,
  History,
  MessageCircle,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react-native";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";

import {
  ActionCardView,
  AnswerCardView,
  ChatComposer,
  ChatThinkingState,
  FeedbackRow,
  MessageBubble,
  SourcesSection,
  SuggestionButton,
} from "@/src/components/chat";
import { ChatKeyboardFrame } from "@/src/components/chat-keyboard-frame";
import { LiveConversationBar } from "@/src/components/live-conversation-bar";
import { ConfirmDialog } from "@/src/components/confirm-dialog";
import { OrdiloChatHero } from "@/src/components/ordilo-chat-hero";
import { OrdiloMark } from "@/src/components/ordilo-mark";
import {
  OrdiloSheet,
  OrdiloSheetHeader,
  type OrdiloSheetHandle,
} from "@/src/components/sheet";
import {
  IconButton,
  IconTile,
  ListGroup,
  ListRow,
  OrdiloButton,
  Screen,
  SectionHeader,
  Skeleton,
} from "@/src/components/ui";
import {
  applyChatEvent,
  buildChatHistory,
  buildMarkTaskDoneUndo,
  CHAT_ERROR_MESSAGE,
  CHAT_RATE_LIMIT_MESSAGE,
  confirmChatAction,
  decideTask,
  getChatActionRoute,
  getChatActionTarget,
  getActionContent,
  sendChatFeedback,
  streamChat,
  type ChatAction,
  type ChatFeedbackReason,
  type ChatMessage,
  type ChatStreamEvent,
} from "@/src/lib/chat";
import {
  deleteConversation,
  dedupeConversationsByTitle,
  formatConversationWhen,
  getConversationTitle,
  listConversations,
  loadConversationPreviews,
  loadConversationMessages,
  type ConversationSummary,
} from "@/src/lib/conversations";
import { buildPersonalChatStarters, retireTaskCard } from "@ordilo/chat-contract";
import { AiConsentProvider, useAiConsent } from "@/src/lib/ai-consent-context";
import { notePositiveMoment } from "@/src/lib/app-review";
import { useBilling } from "@/src/lib/billing";
import { useFamily } from "@/src/lib/family-context";
import { tap } from "@/src/lib/feedback";
import { getSupabase } from "@/src/lib/supabase";
import { fetchFamilyMembers, type FamilyMemberOption } from "@/src/lib/tasks";
import {
  removeVoiceRecording,
  transcribeVoiceRecording,
  VoiceInputError,
} from "@/src/lib/voice";
import { contentEntering } from "@/src/theme/motion";
import { colors, radii, spacing, typography } from "@/src/theme/tokens";
import {
  useNativeLiveConversation,
} from "@/src/lib/live-conversation";

const CHAT_ANSWER_ENTERING = contentEntering();

/**
 * „Ordilo fragen" — the chat with Ordilo. Streams the answer token by
 * token, shows searched sources and proposed actions with explicit
 * confirmation, and mirrors the German copy of the web (suche page).
 * Conversation history lives on the server once a conversation_id
 * arrives; opening a past conversation is a later step.
 */

/** streamChat throws plain Errors carrying an HTTP status field. */
function httpStatusOf(error: unknown): number {
  if (typeof error !== "object" || error === null) return 0;
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" ? status : 0;
}

const MAX_VOICE_RECORDING_MILLIS = 2 * 60 * 1_000;
const VOICE_AUTO_STOP_MILLIS = MAX_VOICE_RECORDING_MILLIS - 1_000;

type VoiceStatus = "idle" | "starting" | "recording" | "transcribing";

interface StarterContext {
  members: FamilyMemberOption[];
  recentDocumentTitle: string | null;
  upcomingTaskTitle: string | null;
}

function titleOf(
  result: PromiseSettledResult<{ data: { title: unknown } | null }>,
): string | null {
  if (result.status !== "fulfilled") return null;
  const title = result.value.data?.title;
  return typeof title === "string" ? title : null;
}

/** Same height as the starter pills, so the composer does not jump when they land. */
function SuggestionsPlaceholder() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.starterRow}
    >
      {[148, 176].map((width) => (
        <Skeleton height={40} key={width} radius={radii.pill} width={width} />
      ))}
    </View>
  );
}

/**
 * Starters sit right above the composer: in thumb reach, next to where a
 * question is typed, and clearly "ask this" rather than another menu.
 */
function StarterPills({
  busy,
  onAsk,
  suggestions,
}: {
  busy: boolean;
  onAsk: (prompt: string) => void;
  suggestions: { label: string; prompt: string }[] | null;
}) {
  if (!suggestions) return <SuggestionsPlaceholder />;
  if (suggestions.length === 0) return null;
  return (
    <ScrollView
      contentContainerStyle={styles.starterRow}
      horizontal
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      style={styles.starterScroller}
    >
      {suggestions.map(({ label, prompt }) => (
        <Pressable
          accessibilityHint="Stellt diese Frage an Ordilo"
          accessibilityLabel={label}
          accessibilityRole="button"
          disabled={busy}
          key={prompt}
          onPress={() => {
            tap();
            onAsk(prompt);
          }}
          style={({ pressed }) => [styles.starterPill, pressed && styles.pressed]}
        >
          <Sparkles color={colors.harborBlue} size={15} strokeWidth={2} />
          <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={styles.starterText}>{label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export default function SucheScreen() {
  // suche is a native modal. iOS can present the root provider's consent
  // sheet underneath it, out of reach for touch and VoiceOver, so the sheet
  // renders inside this screen, the same way /scan does it.
  return (
    <AiConsentProvider
      renderSheet={(consentSheet) => (
        <SucheScreenContent consentSheet={consentSheet} />
      )}
      sheetOnScreen
    />
  );
}

function SucheScreenContent({ consentSheet }: { consentSheet: ReactNode }) {
  const router = useRouter();
  const { family } = useFamily();
  // `isPlus` stays true while the billing rollout flag is off, so the
  // button only opens the paywall once RevenueCat actually enforces Plus.
  const { enabled: billingEnabled, isPlus } = useBilling();
  // Without billing, only a server-granted plan (e.g. founding beta
  // families) unlocks Live; the server stays the authority either way.
  // Re-read on every focus: the plan can be granted or revoked by hand.
  const [serverLiveAccess, setServerLiveAccess] = useState(false);
  const familyId = family?.id;
  useFocusEffect(
    useCallback(() => {
      if (billingEnabled || !familyId) {
        setServerLiveAccess(false);
        return;
      }
      let active = true;
      void getSupabase()
        .rpc("get_family_entitlement", { p_family_id: familyId })
        .then(({ data }) => {
          const plan = (data as { plan?: string } | null)?.plan;
          if (active) setServerLiveAccess(Boolean(plan && plan !== "free"));
        });
      return () => {
        active = false;
      };
    }, [billingEnabled, familyId]),
  );
  // Mirrors the server's LIVE_CONVERSATION_PREVIEW for local device tests;
  // it only shows the action, the server still grants or refuses Live.
  const livePreview = process.env.EXPO_PUBLIC_LIVE_CONVERSATION_PREVIEW === "1";
  const liveAvailable = billingEnabled || serverLiveAccess || livePreview;
  const { ensureAiConsent } = useAiConsent();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState(() => (typeof q === "string" ? q : ""));
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  // Null until every read behind the starters has settled.
  const [starterContext, setStarterContext] = useState<StarterContext | null>(null);
  const recentDocumentTitle = starterContext?.recentDocumentTitle ?? null;
  const [historyLoading, setHistoryLoading] = useState<string | null>(null);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [deleteCandidate, setDeleteCandidate] = useState<ConversationSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const historySheetRef = useRef<OrdiloSheetHandle>(null);
  const pendingHistoryRef = useRef<ConversationSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingAnswer, setSavingAnswer] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("idle");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const inputRef = useRef<TextInput>(null);
  const scrollRef = useRef<ScrollView>(null);
  const followAnswer = useRef(true);
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatOperationIds = useRef(new Map<string, string>());
  useEffect(() => () => chatAbortRef.current?.abort(), []);
  const counter = useRef(0);
  const lastQuestion = useRef<string | null>(null);
  const voiceIntent = useRef(false);
  const voiceStatusRef = useRef<VoiceStatus>("idle");
  const transcriptionAbortController = useRef<AbortController | null>(null);
  const autoStoppingVoice = useRef(false);
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const recorderState = useAudioRecorderState(recorder);

  useEffect(() => {
    voiceStatusRef.current = voiceStatus;
  }, [voiceStatus]);

  // Who the family is and what arrived last make the first suggestions
  // real; past conversations make coming back possible.
  const refreshConversations = useCallback(async () => {
    if (!family) return;
    try {
      setConversations(await listConversations(family.id));
    } catch {
      // The list is a convenience; a failed read leaves the empty state calm.
    }
  }, [family]);

  useEffect(() => {
    if (!family) return;
    let cancelled = false;
    // The starters are built from all three reads at once. Settling them one
    // by one swapped a fallback question for a personal one about a second
    // after the screen appeared. Async wrappers turn a synchronous throw
    // into a settled rejection instead of breaking the effect.
    void Promise.allSettled([
      (async () => fetchFamilyMembers(family.id))(),
      (async () =>
        getSupabase()
          .from("documents")
          .select("title")
          .eq("family_id", family.id)
          .eq("status", "confirmed")
          .not("title", "is", null)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle())(),
      (async () =>
        getSupabase()
          .from("tasks")
          .select("title")
          .eq("family_id", family.id)
          .eq("status", "open")
          .eq("confirmed", true)
          .order("due_date", { ascending: true, nullsFirst: false })
          .limit(1)
          .maybeSingle())(),
    ]).then(([memberRows, documentRow, taskRow]) => {
      if (cancelled) return;
      // A failed read leaves its starter on the general fallback question.
      setStarterContext({
        members: memberRows.status === "fulfilled" ? memberRows.value : [],
        recentDocumentTitle: titleOf(documentRow),
        upcomingTaskTitle: titleOf(taskRow),
      });
    });
    void Promise.resolve().then(() => refreshConversations());
    return () => {
      cancelled = true;
    };
  }, [family, refreshConversations]);

  const recentConversations = useMemo(
    () => dedupeConversationsByTitle(conversations).slice(0, 3),
    [conversations],
  );
  const recentIds = recentConversations.map((conversation) => conversation.id).join(",");
  useEffect(() => {
    if (!recentIds) return;
    let cancelled = false;
    // A preview is a convenience; without it the row keeps its date.
    void loadConversationPreviews(recentIds.split(","))
      .then((next) => {
        if (!cancelled) setPreviews((current) => ({ ...current, ...next }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [recentIds]);

  const hasFamily = Boolean(family);
  const suggestions = useMemo(() => {
    if (starterContext) return buildPersonalChatStarters(starterContext);
    // Without a family nothing personal will arrive; general starters
    // are the final answer rather than a placeholder that never resolves.
    return hasFamily ? null : buildPersonalChatStarters({ members: [] });
  }, [hasFamily, starterContext]);
  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === conversationId) ?? null,
    [conversations, conversationId],
  );

  const openConversation = useCallback(async (conversation: ConversationSummary) => {
    if (busy) return;
    setHistoryLoading(conversation.id);
    try {
      const restored = await loadConversationMessages(conversation.id);
      setMessages(restored);
      setConversationId(conversation.id);
      setInput("");
      lastQuestion.current = null;
    } catch {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setHistoryLoading(null);
    }
  }, [busy]);

  const chooseHistory = useCallback((conversation: ConversationSummary) => {
    pendingHistoryRef.current = conversation;
    historySheetRef.current?.dismiss();
  }, []);

  const finishHistoryChoice = useCallback(() => {
    const conversation = pendingHistoryRef.current;
    pendingHistoryRef.current = null;
    if (conversation) void openConversation(conversation);
  }, [openConversation]);

  const removeConversation = useCallback(async () => {
    if (!deleteCandidate) return;
    setDeleting(true);
    try {
      await deleteConversation(deleteCandidate.id);
      setConversations((current) =>
        current.filter((conversation) => conversation.id !== deleteCandidate.id),
      );
      if (conversationId === deleteCandidate.id) {
        setMessages([]);
        setConversationId(null);
      }
      setDeleteCandidate(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setDeleting(false);
    }
  }, [conversationId, deleteCandidate]);

  const nextId = useCallback((prefix: string) => {
    counter.current += 1;
    return `${prefix}-${counter.current}`;
  }, []);

  const updateMessage = useCallback(
    (id: string, updater: (message: ChatMessage) => ChatMessage) => {
      setMessages((current) =>
        current.map((message) => (message.id === id ? updater(message) : message)),
      );
    },
    [],
  );

  const updateAction = useCallback(
    (messageId: string, actionId: string, updater: (action: ChatAction) => ChatAction) => {
      updateMessage(messageId, (message) => ({
        ...message,
        actions: message.actions.map((action) =>
          action.id === actionId ? updater(action) : action,
        ),
      }));
    },
    [updateMessage],
  );

  const createAssistantMessage = useCallback((): ChatMessage => {
    return {
      id: nextId("assistant"),
      createdAt: new Date().toISOString(),
      dbId: null,
      role: "assistant",
      text: "",
      card: null,
      sources: [],
      suggestion: null,
      responseState: "answered",
      actions: [],
      toolCalls: [],
      status: "streaming",
      feedback: null,
    };
  }, [nextId]);

  /** Streams one answer into the given assistant bubble. Owns busy state. */
  const runStream = useCallback(
    async (
      question: string,
      assistantMessage: ChatMessage,
      history: { role: "user" | "assistant"; content: string }[],
      repair?: {
        messageId: string;
        reasons: ChatFeedbackReason[];
        comment?: string;
        originalMessage: ChatMessage;
      },
      retryOperationId?: string,
      // A Live turn: short spoken answer, and every stream event is
      // mirrored to the Live hook for its progress line.
      voice?: { onEvent: (event: ChatStreamEvent) => void; signal: AbortSignal },
    ) => {
      if (!family) return null;
      const operationId = retryOperationId ?? randomUUID();
      chatOperationIds.current.set(assistantMessage.id, operationId);
      lastQuestion.current = question;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setBusy(true);
      followAnswer.current = true;
      const abort = new AbortController();
      chatAbortRef.current = abort;
      const interrupt = () => abort.abort();
      voice?.signal.addEventListener("abort", interrupt);
      if (voice?.signal.aborted) interrupt();
      let receivedDone = false;
      let receivedReady = false;
      let receivedError = false;
      let receivedSources = false;
      let pendingText = "";
      let accumulatedText = "";
      let textFlushTimer: ReturnType<typeof setTimeout> | null = null;
      const flushPendingText = () => {
        if (textFlushTimer) {
          clearTimeout(textFlushTimer);
          textFlushTimer = null;
        }
        if (!pendingText) return;
        const content = pendingText;
        pendingText = "";
        updateMessage(assistantMessage.id, (message) =>
          applyChatEvent(message, { type: "text", content }),
        );
      };

      try {
        await streamChat(
          {
            familyId: family.id,
            message: question,
            operationId,
            conversationId,
            history,
            repair: repair
              ? {
                  messageId: repair.messageId,
                  reasons: repair.reasons,
                  comment: repair.comment,
                }
              : undefined,
            mode: voice ? "voice" : undefined,
          },
          (event) => {
            if (abort.signal.aborted) return;
            voice?.onEvent(event);
            if (event.type === "text") {
              accumulatedText += event.content;
              pendingText += event.content;
              textFlushTimer ??= setTimeout(flushPendingText, 32);
              return;
            }
            if (event.type === "replace") {
              accumulatedText = event.content;
            }
            flushPendingText();
            if (event.type === "conversation") {
              setConversationId(event.conversationId);
              return;
            }
            updateMessage(assistantMessage.id, (message) =>
              applyChatEvent(message, event),
            );
            if (event.type === "answer_ready") {
              receivedReady = true;
              setSavingAnswer(true);
            }
            if (event.type === "sources" && event.sources.length > 0) {
              receivedSources = true;
            }
            if (event.type === "done") {
              receivedDone = true;
              chatOperationIds.current.delete(assistantMessage.id);
              void Haptics.notificationAsync(
                Haptics.NotificationFeedbackType.Success,
              );
              void refreshConversations();
              // Positive moment: a grounded answer with sources. Not during
              // Live voice turns or answer repairs.
              if (receivedSources && !receivedError && !voice && !repair) {
                void notePositiveMoment("chat_answer_with_sources");
              }
            } else if (event.type === "error") {
              receivedError = true;
            }
          },
          abort.signal,
        );
        flushPendingText();
        if ((!receivedDone || receivedError) && receivedReady && !repair) {
          updateMessage(assistantMessage.id, (message) => ({ ...message, saveWarning: !message.dbId }));
        } else if (!receivedDone || receivedError) {
          if (repair) {
            updateMessage(assistantMessage.id, () => repair.originalMessage);
            throw new Error("Chat repair stream incomplete");
          } else {
            updateMessage(assistantMessage.id, (message) => ({
              ...message,
              text: CHAT_ERROR_MESSAGE,
              status: "error",
            }));
          }
        }
        return accumulatedText.trim() || null;
      } catch (error) {
        if (textFlushTimer) {
          clearTimeout(textFlushTimer);
          textFlushTimer = null;
        }
        pendingText = "";
        if (receivedReady && !repair) {
          updateMessage(assistantMessage.id, (message) => ({ ...message, saveWarning: !message.dbId }));
          return accumulatedText.trim() || null;
        }
        if (abort.signal.aborted) {
          updateMessage(assistantMessage.id, (message) => repair ? repair.originalMessage : ({
            ...message, text: message.status === "done" ? message.text : "Antwort gestoppt.",
            status: "done", responseState: undefined,
          }));
          if (repair) throw error;
          return null;
        }
        const status = httpStatusOf(error);
        updateMessage(assistantMessage.id, (message) =>
          repair
            ? repair.originalMessage
            : {
                ...message,
                text:
                  status === 429
                    ? error instanceof Error
                      ? error.message
                      : CHAT_RATE_LIMIT_MESSAGE
                    : CHAT_ERROR_MESSAGE,
                status: status === 429 ? "rate_limited" : "error",
              },
        );
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        if (repair) throw error;
        return null;
      } finally {
        flushPendingText();
        voice?.signal.removeEventListener("abort", interrupt);
        if (chatAbortRef.current === abort) chatAbortRef.current = null;
        setSavingAnswer(false);
        setBusy(false);
      }
    },
    [conversationId, family, refreshConversations, updateMessage],
  );

  const send = useCallback(
    async (
      question: string,
      voice?: { onEvent: (event: ChatStreamEvent) => void; signal: AbortSignal },
    ) => {
      const trimmed = question.trim();
      if (!trimmed || (busy && (!voice || chatAbortRef.current)) || !family || voice?.signal.aborted) return null;
      // Apple 5.1.2(i): the question and its document context go to
      // OpenAI — collect the explicit consent before the turn exists.
      if (!(await ensureAiConsent()) || voice?.signal.aborted) return null;

      const userMessage: ChatMessage = {
        id: nextId("user"),
        createdAt: new Date().toISOString(),
        dbId: null,
        role: "user",
        text: trimmed,
        card: null,
        sources: [],
        suggestion: null,
        responseState: "answered",
        actions: [],
        toolCalls: [],
        status: "done",
        feedback: null,
      };
      const assistantMessage = createAssistantMessage();

      const history = buildChatHistory(messages);
      setMessages((current) => [...current, userMessage, assistantMessage]);
      setInput("");
      return runStream(
        trimmed,
        assistantMessage,
        history,
        undefined,
        undefined,
        voice,
      );
    },
    [busy, createAssistantMessage, ensureAiConsent, family, messages, nextId, runStream],
  );

  /**
   * „Nochmal fragen": replaces only the failed assistant bubble. The
   * original user bubble stays — the retry must not duplicate the turn
   * in the UI or send the same question twice in the history.
   */
  const retry = useCallback(
    async (failedMessageId: string) => {
      if (busy || !family) return;
      const index = messages.findIndex((message) => message.id === failedMessageId);
      if (index < 0) return;
      const userMessage = [...messages.slice(0, index)]
        .reverse()
        .find((message) => message.role === "user");
      if (!userMessage) return;
      // Retrying sends the question to OpenAI again — consent first.
      if (!(await ensureAiConsent())) return;

      const history = buildChatHistory(
        messages.filter(
          (message) =>
            message.id !== failedMessageId && message.id !== userMessage.id,
        ),
      );
      const assistantMessage = createAssistantMessage();
      const operationId = chatOperationIds.current.get(failedMessageId);
      chatOperationIds.current.delete(failedMessageId);
      setMessages((current) => [
        ...current.filter((message) => message.id !== failedMessageId),
        assistantMessage,
      ]);
      void runStream(
        userMessage.text,
        assistantMessage,
        history,
        undefined,
        operationId,
      );
    },
    [busy, createAssistantMessage, ensureAiConsent, family, messages, runStream],
  );

  const confirmAction = useCallback(
    async (messageId: string, action: ChatAction) => {
      if (!family) return;
      updateAction(messageId, action.id, (current) => ({
        ...current,
        state: "confirming",
        error: undefined,
        errorOperation: undefined,
      }));
      try {
        const response = await confirmChatAction(family.id, action);
        if (!response.success) {
          throw new Error(response.error ?? "Aktion fehlgeschlagen");
        }
        const undo = buildMarkTaskDoneUndo(action, response.result);
        // Remember what was created so the card can offer to open it.
        const target =
          getChatActionTarget(action.toolName, response.result) ?? undefined;
        updateAction(messageId, action.id, (current) => ({
          ...current,
          state: "confirmed",
          target,
          undo,
        }));
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        updateAction(messageId, action.id, (current) => ({
          ...current,
          state: "error",
          error: "Das hat nicht geklappt. Bitte versuch es nochmal.",
          errorOperation: "confirm",
        }));
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
    },
    [family, updateAction],
  );

  /**
   * "Termin öffnen" — leaves the chat modal for the thing that was just
   * created, so a confirmed action ends somewhere instead of nowhere.
   */
  const openActionTarget = useCallback(
    (action: ChatAction) => {
      if (!action.target) return;
      const route = getChatActionRoute(action.target);
      void Haptics.selectionAsync();
      // dismissTo, not replace: the chat is a modal, and the planner is
      // already behind it — popping to it keeps the tab bar and applies
      // the deep-link params in one move.
      router.dismissTo(
        route.params
          ? { pathname: route.pathname, params: route.params }
          : route.pathname,
      );
    },
    [router],
  );

  const undoAction = useCallback(
    async (messageId: string, action: ChatAction) => {
      if (!family || !action.undo) return;
      updateAction(messageId, action.id, (current) => ({
        ...current,
        state: "undoing",
        error: undefined,
        errorOperation: undefined,
      }));
      try {
        const response = await confirmChatAction(family.id, {
          id: action.undo.id,
          toolName: action.undo.toolName,
          args: action.undo.args,
        });
        if (!response.success) {
          throw new Error(response.error ?? "Undo fehlgeschlagen");
        }
        updateAction(messageId, action.id, (current) => ({
          ...current,
          state: "undone",
        }));
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        updateAction(messageId, action.id, (current) => ({
          ...current,
          state: "error",
          error: "Rückgängig machen hat nicht geklappt.",
          errorOperation: "undo",
        }));
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
    },
    [family, updateAction],
  );

  const sendFeedback = useCallback(
    async (
      message: ChatMessage,
      feedback: "positive" | "negative",
      reasons: ChatFeedbackReason[],
      comment: string,
      repairRequested = false,
    ) => {
      if (!family || !message.dbId) return;
      // sendChatFeedback throws a German ApiError on failure.
      await sendChatFeedback({
        messageId: message.dbId,
        feedback,
        reasons: feedback === "negative" ? reasons : undefined,
        comment: feedback === "negative" && comment.trim() ? comment.trim() : undefined,
        repairRequested,
      });
      updateMessage(message.id, (current) => ({
        ...current,
        feedback,
      }));
    },
    [family, updateMessage],
  );

  const repairAnswer = useCallback(
    async (
      message: ChatMessage,
      reasons: ChatFeedbackReason[],
      comment: string,
    ) => {
      if (busy || !message.dbId) return;
      // A repair re-sends the question to OpenAI — consent first.
      if (!(await ensureAiConsent())) return;
      const targetIndex = messages.findIndex(
        (candidate) => candidate.id === message.id,
      );
      const userIndex = messages
        .slice(0, targetIndex)
        .map((candidate, index) => ({ candidate, index }))
        .reverse()
        .find(({ candidate }) => candidate.role === "user")?.index;
      if (userIndex === undefined) return;

      const userMessage = messages[userIndex];
      const history = buildChatHistory(messages.slice(0, userIndex));
      const replacement: ChatMessage = {
        ...createAssistantMessage(),
        id: message.id,
        dbId: message.dbId,
      };
      const originalMessage: ChatMessage = {
        ...message,
        feedback: "negative",
      };
      setMessages((current) =>
        current.map((candidate) =>
          candidate.id === message.id ? replacement : candidate,
        ),
      );
      await runStream(userMessage.text, replacement, history, {
        messageId: message.dbId,
        reasons,
        comment: comment || undefined,
        originalMessage,
      });
    },
    [busy, createAssistantMessage, ensureAiConsent, messages, runStream],
  );

  const startNewChat = useCallback(() => {
    setMessages([]);
    setConversationId(null);
    setInput("");
    lastQuestion.current = null;
    inputRef.current?.focus();
  }, []);

  const adjustAction = useCallback(
    async (messageId: string, action: ChatAction) => {
      if (action.id.startsWith("task-v2:")) {
        if (!await retireTaskCard(action.id, decideTask)) {
          Alert.alert("Bitte lade den Chat neu.");
          return;
        }
        updateAction(messageId, action.id, a => ({ ...a, state: "dismissed" }));
      }
      const content = getActionContent(action);
      setInput(`Vorschlag von Ordilo: ${content.title} — bitte ändere: `);
      inputRef.current?.focus();
    },
    [updateAction],
  );

  const openDocument = useCallback(
    (documentId: string) => {
      router.push(`/document/${documentId}`);
    },
    [router],
  );

  const live = useNativeLiveConversation({
    familyId: family?.id ?? "",
    onTurn: (transcript, onEvent, signal) => send(transcript, { onEvent, signal }),
    onError: (message) => {
      setVoiceError(message);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      void AccessibilityInfo.announceForAccessibility(message);
    },
    onPremiumRequired: (_message) => {
      // While the rollout flag is off there is no Plus to buy, so the
      // server's "in Premium enthalten" would point at a store that does
      // not exist. Say it plainly; the free dictation mic stays available.
      if (!billingEnabled) {
        const unavailable =
          "Live sprechen gibt es noch nicht. Sprich deine Frage über das Mikrofon ein oder schreib sie.";
        setVoiceError(unavailable);
        void AccessibilityInfo.announceForAccessibility(unavailable);
        return;
      }
      router.push("/paywall");
    },
  });
  const liveActive = live.status !== "idle";

  /** iOS and Android both open this app's system settings; the alert is
   *  the fallback for builds where the intent is rejected. */
  const openMicSettings = useCallback(() => {
    void Haptics.selectionAsync();
    Linking.openSettings().catch(() => {
      Alert.alert(
        "Mikrofon erlauben",
        "Öffne die Einstellungen deines Geräts und erlaube Ordilo das Mikrofon.",
      );
    });
  }, []);

  const openContact = useCallback(
    (contactId: string) => {
      router.push(`/contacts/${contactId}`);
    },
    [router],
  );

  const resetVoiceUi = useCallback(() => {
    voiceStatusRef.current = "idle";
    setVoiceStatus("idle");
    autoStoppingVoice.current = false;
  }, []);

  const discardVoiceRecording = useCallback(
    async (options: { feedback?: boolean; resetUi?: boolean } = {}) => {
      const { feedback = true, resetUi = true } = options;
      voiceIntent.current = false;
      transcriptionAbortController.current?.abort();
      transcriptionAbortController.current = null;
      try {
        await recorder.stop();
      } catch {
        // The recorder may not have started or iOS may have stopped it already.
      } finally {
        removeVoiceRecording(recorder.uri);
        await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
        if (resetUi) resetVoiceUi();
        if (feedback) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          void AccessibilityInfo.announceForAccessibility("Aufnahme verworfen.");
        }
      }
    },
    [recorder, resetVoiceUi],
  );

  const finishVoice = useCallback(
    async (reachedDurationLimit = false) => {
      if (voiceStatusRef.current === "starting") {
        await discardVoiceRecording({ feedback: false });
        return;
      }
      if (voiceStatusRef.current !== "recording") return;
      voiceIntent.current = false;
      voiceStatusRef.current = "transcribing";
      setVoiceStatus("transcribing");
      if (reachedDurationLimit) {
        setVoiceError("Die Aufnahme ist nach zwei Minuten beendet worden.");
      }
      let uri: string | null = null;
      try {
        const finalDurationMillis = Math.round(recorder.currentTime * 1_000);
        await recorder.stop();
        uri = recorder.uri;
        if (!uri || !family) {
          throw new VoiceInputError("Keine Aufnahme vorhanden.");
        }
        if (finalDurationMillis < 500) {
          throw new VoiceInputError(
            "Die Aufnahme war zu kurz. Halte das Mikrofon etwas länger.",
          );
        }

        void AccessibilityInfo.announceForAccessibility(
          "Aufnahme beendet. Sprache wird in Text umgewandelt.",
        );
        const controller = new AbortController();
        transcriptionAbortController.current = controller;
        const transcript = await transcribeVoiceRecording({
          familyId: family.id,
          signal: controller.signal,
          uri,
        });
        if (transcript) {
          setInput((current) => (current ? `${current} ${transcript}` : transcript));
          inputRef.current?.focus();
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          void AccessibilityInfo.announceForAccessibility(
            "Text eingefügt. Du kannst ihn jetzt prüfen und senden.",
          );
        } else {
          setVoiceError("Ich konnte nichts hören. Bitte versuch es nochmal.");
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        setVoiceError(
          error instanceof VoiceInputError
            ? error.message
            : "Die Spracheingabe hat nicht geklappt.",
        );
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        void AccessibilityInfo.announceForAccessibility(
          "Die Spracheingabe hat nicht geklappt.",
        );
      } finally {
        transcriptionAbortController.current = null;
        removeVoiceRecording(uri ?? recorder.uri);
        await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
        resetVoiceUi();
      }
    },
    [
      family,
      recorder,
      discardVoiceRecording,
      resetVoiceUi,
    ],
  );

  const startVoice = useCallback(async () => {
    if (busy || voiceStatusRef.current !== "idle") return;
    setVoiceError(null);
    // Apple 5.1.2(i): the recording is transcribed by OpenAI — collect
    // consent before the microphone is even asked for.
    if (!(await ensureAiConsent())) return;
    voiceIntent.current = true;
    voiceStatusRef.current = "starting";
    setVoiceStatus("starting");
    const permission = await AudioModule.requestRecordingPermissionsAsync();
    if (!voiceIntent.current) return;
    if (!permission.granted) {
      setVoiceError("Bitte erlaube Ordilo den Zugriff auf dein Mikrofon.");
      resetVoiceUi();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      void AccessibilityInfo.announceForAccessibility(
        "Kein Zugriff auf das Mikrofon.",
      );
      return;
    }
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (!voiceIntent.current) return;
      await recorder.prepareToRecordAsync();
      if (!voiceIntent.current) return;
      recorder.record();
      // Press-out can arrive before React commits the state update. Keep the
      // imperative guard in sync with the native recorder immediately.
      voiceStatusRef.current = "recording";
      setVoiceStatus("recording");
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      void AccessibilityInfo.announceForAccessibility("Aufnahme läuft.");
    } catch {
      await discardVoiceRecording({ feedback: false });
      setVoiceError("Die Aufnahme konnte nicht gestartet werden.");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  }, [busy, discardVoiceRecording, ensureAiConsent, recorder, resetVoiceUi]);

  useEffect(() => {
    if (
      voiceStatus === "recording" &&
      recorderState.durationMillis >= VOICE_AUTO_STOP_MILLIS &&
      !autoStoppingVoice.current
    ) {
      autoStoppingVoice.current = true;
      const timeout = setTimeout(() => {
        void finishVoice(true);
      }, 0);
      return () => clearTimeout(timeout);
    }
  }, [finishVoice, recorderState.durationMillis, voiceStatus]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active" && voiceStatusRef.current !== "idle") {
        void discardVoiceRecording();
      }
    });
    return () => {
      subscription.remove();
      if (voiceStatusRef.current !== "idle") {
        void discardVoiceRecording({ feedback: false, resetUi: false });
      }
    };
  }, [discardVoiceRecording]);

  const { fontScale } = useWindowDimensions();

  const latestRepairableMessageId = busy
    ? null
    : messages
        .slice()
        .reverse()
        .find(
          (message) =>
            message.role === "assistant" &&
            message.status === "done" &&
            message.dbId,
        )?.id ?? null;

  return (
    // suche is a native modal, so the root BottomSheetModalProvider's
    // portal renders underneath it. The history sheet needs a host of
    // its own inside the modal to appear on top.
    <GestureHandlerRootView style={styles.flex}>
      <BottomSheetModalProvider>
        <Screen style={styles.screen}>
          <View style={styles.topbar}>
            <Pressable
              accessibilityLabel="Schließen"
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => router.back()}
              style={styles.back}
            >
              <ChevronDown color={colors.graphite} size={24} />
            </Pressable>
            <View
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              style={styles.topAvatar}
            >
              <OrdiloMark size={30} />
            </View>
            <View style={styles.topCopy}>
              <Text accessibilityRole="header" numberOfLines={1} style={styles.topTitle} maxFontSizeMultiplier={1.4}>
                {activeConversation ? getConversationTitle(activeConversation) : "Ordilo fragen"}
              </Text>
              {activeConversation ? (
                <Text numberOfLines={1} style={styles.topSubtitle}>
                  {formatConversationWhen(activeConversation.updatedAt)}
                </Text>
              ) : null}
            </View>
            {conversations.length > 0 ? (
              <IconButton
                accessibilityHint="Zeigt frühere Gespräche"
                accessibilityLabel="Verlauf"
                icon={History}
                onPress={() => historySheetRef.current?.present()}
                tone="plain"
              />
            ) : null}
            <IconButton
              accessibilityHint="Beginnt ein neues Gespräch"
              accessibilityLabel="Neues Gespräch"
              disabled={busy || messages.length === 0}
              icon={Plus}
              onPress={startNewChat}
              tone="quiet"
            />
          </View>

          <ChatKeyboardFrame footerStyle={styles.composerSafeArea} composer={<>
              {liveActive ? (
                <LiveConversationBar
                  lastTranscript={live.lastTranscript}
                  muted={live.muted}
                  onStop={live.stop}
                  onToggleMute={() => {
                    void Haptics.selectionAsync();
                    live.toggleMute();
                  }}
                  previousTranscript={live.previousTranscript}
                  readLevel={live.readLevel}
                  progress={live.progress}
                  status={live.status}
                />
              ) : (
                <>
                  {voiceError ? (
                    <View style={styles.voiceErrorBlock}>
                      <Text accessibilityRole="alert" style={styles.voiceError}>
                        {voiceError}
                      </Text>
                      {live.micBlocked ? (
                        <Pressable
                          accessibilityHint="Öffnet die Geräte-Einstellungen für Ordilo"
                          accessibilityLabel="Einstellungen öffnen"
                          accessibilityRole="button"
                          hitSlop={8}
                          onPress={openMicSettings}
                          style={styles.voiceErrorAction}
                        >
                          <Text style={styles.voiceErrorActionText}>
                            Einstellungen öffnen
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                  {messages.length === 0 && !input.trim() ? (
                    <StarterPills busy={busy} onAsk={(prompt) => void send(prompt)} suggestions={suggestions} />
                  ) : null}
                  <ChatComposer
                    busy={busy}
                    inputRef={inputRef}
                    onChange={setInput}
                    // Starting Live asks for AI consent and the microphone, so
                    // a family the server would refuse never sees the action;
                    // dictation stays available.
                    onLiveStart={liveAvailable ? () => {
                      setVoiceError(null);
                      // Live streams speech to OpenAI in real time — the
                      // consent sheet comes before the paywall.
                      void (async () => {
                        if (!(await ensureAiConsent())) return;
                        if (!isPlus) {
                          router.push("/paywall");
                          return;
                        }
                        void live.start();
                      })();
                    } : undefined}
                    onSend={() => void send(input)}
                    onStop={savingAnswer ? undefined : () => chatAbortRef.current?.abort()}
                    onVoiceStart={() => void startVoice()}
                    onVoiceCancel={() => void discardVoiceRecording()}
                    onVoiceFinish={() => void finishVoice()}
                    value={input}
                    voiceDurationMillis={recorderState.durationMillis}
                    voiceLevel={Math.max(0, Math.min(1, ((recorderState.metering ?? -60) + 60) / 60))}
                    voiceStatus={voiceStatus}
                  />
                </>
              )}
          </>}>
            <ScrollView
              contentContainerStyle={styles.content}
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              // Auto-scroll is for conversations: the empty welcome state
              // starts at the top so the hero and heading stay fully visible
              // on short screens instead of being scrolled past.
              onContentSizeChange={() => {
                if (messages.length > 0 && followAnswer.current) {
                  scrollRef.current?.scrollToEnd({ animated: false });
                }
              }}
              onScroll={({ nativeEvent }) => {
                followAnswer.current = nativeEvent.contentSize.height - nativeEvent.layoutMeasurement.height - nativeEvent.contentOffset.y < 80;
              }}
              scrollEventThrottle={32}
              ref={scrollRef}
              showsVerticalScrollIndicator={false}
            >
              {messages.length === 0 ? (
                <View style={styles.empty}>
                  <OrdiloChatHero compact={conversations.length > 0 || Boolean(recentDocumentTitle)} />
                  <View style={styles.welcomeCopy}>
                    <Text style={styles.emptyHeading}>Was möchtest du wissen?</Text>
                    <Text style={styles.emptyText}>
                      Ordilo kennt eure Dokumente, Termine und Aufgaben und
                      antwortet mit Quelle.
                    </Text>
                  </View>
                  {recentConversations.length > 0 ? (
                    <View style={styles.recentBlock}>
                      <SectionHeader
                        action={
                          conversations.length > recentConversations.length
                            ? {
                                label: "Alle",
                                onPress: () => historySheetRef.current?.present(),
                                accessibilityLabel: "Alle Gespräche anzeigen",
                              }
                            : undefined
                        }
                        title={fontScale > 1.3 ? "Verlauf" : "Zuletzt gefragt"}
                      />
                      <ListGroup>
                        {recentConversations.map((conversation, index) => (
                          <ListRow
                            accessibilityHint="Öffnet das frühere Gespräch"
                            chevron={historyLoading !== conversation.id}
                            first={index === 0}
                            key={conversation.id}
                            meta={previews[conversation.id]
                              ? <Text style={styles.recentWhen}>{formatConversationWhen(conversation.updatedAt)}</Text>
                              : undefined}
                            onPress={() => void openConversation(conversation)}
                            subtitle={previews[conversation.id] ?? formatConversationWhen(conversation.updatedAt)}
                            subtitleLines={2}
                            title={getConversationTitle(conversation)}
                            titleLines={2}
                            trailing={historyLoading === conversation.id
                              ? <ActivityIndicator color={colors.harborBlue} size="small" />
                              : undefined}
                          />
                        ))}
                      </ListGroup>
                    </View>
                  ) : null}
                </View>
              ) : (
                <>
                  <View style={styles.dayDivider}>
                    <Text style={styles.dayDividerText}>
                      {activeConversation
                        ? formatConversationWhen(activeConversation.createdAt)
                        : "Heute"}
                    </Text>
                  </View>
                  {messages.map((message) =>
                    message.role === "user" ? (
                      <MessageBubble key={message.id} message={message} />
                    ) : (
                      <View key={message.id} style={styles.assistantBlock}>
                        {message.status === "streaming" &&
                        !message.text && !message.card &&
                        message.actions.length === 0 ? (
                          <ChatThinkingState toolCalls={message.toolCalls} />
                        ) : (
                          <Animated.View entering={CHAT_ANSWER_ENTERING}>
                            <MessageBubble message={message}>
                              {message.card ? (
                                <AnswerCardView
                                  card={message.card}
                                  onOpenContact={openContact}
                                  onOpenDocument={openDocument}
                                />
                              ) : null}
                              {message.sources.length > 0 &&
                              message.status === "done" ? (
                                <SourcesSection
                                  onOpenDocument={openDocument}
                                  sources={message.sources}
                                />
                              ) : null}
                              {message.suggestion &&
                              message.status === "done" ? (
                                <SuggestionButton
                                  label={message.suggestion.label}
                                  onPress={() =>
                                    void send(message.suggestion!.prompt)
                                  }
                                />
                              ) : null}
                              {message.actions.map((action) => (
                                <ActionCardView
                                  action={action}
                                  key={action.id}
                                  onAdjust={() => void adjustAction(message.id, action)}
                                  onConfirm={() =>
                                    void confirmAction(message.id, action)
                                  }
                                  onDismiss={async () => {
                                    if (action.id.startsWith("task-v2:")) {
                                      try {
                                        const result = await decideTask(action.id, "reject");
                                        if (!["expired", "rejected"].includes(result.state)) return;
                                      } catch {
                                        Alert.alert("Ablehnen hat nicht geklappt.");
                                        return;
                                      }
                                    }
                                    updateAction(message.id, action.id, current => ({ ...current, state: "dismissed" }));
                                  }}
                                  onOpenTarget={
                                    action.target
                                      ? () => openActionTarget(action)
                                      : undefined
                                  }
                                  onUndo={() => void undoAction(message.id, action)}
                                />
                              ))}
                              {message.status === "done" && message.dbId ? (
                                <FeedbackRow
                                  message={message}
                                  onSend={(
                                    feedback,
                                    reasons,
                                    comment,
                                    repairRequested,
                                  ) =>
                                    sendFeedback(
                                      message,
                                      feedback,
                                      reasons,
                                      comment,
                                      repairRequested,
                                    )
                                  }
                                  onRepair={
                                    message.id === latestRepairableMessageId
                                      ? (reasons, comment) =>
                                          repairAnswer(
                                            message,
                                            reasons,
                                            comment,
                                          )
                                      : undefined
                                  }
                                  onRepairStart={() => setBusy(true)}
                                />
                              ) : null}
                              {message.status === "error" ? (
                                <OrdiloButton
                                  onPress={() => retry(message.id)}
                                  title="Nochmal fragen"
                                  variant="outline"
                                />
                              ) : null}
                            </MessageBubble>
                          </Animated.View>
                        )}
                      </View>
                    ),
                  )}
                </>
              )}
            </ScrollView>

          </ChatKeyboardFrame>

          <OrdiloSheet
            accessibilityLabel="Frühere Gespräche"
            contentContainerStyle={styles.historySheet}
            detached
            onDismiss={finishHistoryChoice}
            ref={historySheetRef}
          >
            <OrdiloSheetHeader
              subtitle="Ordilo merkt sich, worüber ihr gesprochen habt."
              title="Frühere Gespräche"
            />
            <ListGroup style={styles.historyList}>
              {conversations.map((conversation, index) => (
                <ListRow
                  accessibilityHint="Öffnet das Gespräch"
                  first={index === 0}
                  key={conversation.id}
                  leading={
                    <IconTile tint={colors.washSageSoft}>
                      <MessageCircle color={colors.harborBlue} size={19} strokeWidth={1.9} />
                    </IconTile>
                  }
                  onPress={() => chooseHistory(conversation)}
                  subtitle={formatConversationWhen(conversation.updatedAt)}
                  title={getConversationTitle(conversation)}
                  trailing={
                    <Pressable
                      accessibilityLabel={`${getConversationTitle(conversation)} löschen`}
                      accessibilityRole="button"
                      hitSlop={8}
                      onPress={() => {
                        historySheetRef.current?.dismiss();
                        setDeleteCandidate(conversation);
                      }}
                      style={styles.historyDelete}
                    >
                      <Trash2 color={colors.mistDark} size={18} strokeWidth={1.9} />
                    </Pressable>
                  }
                />
              ))}
            </ListGroup>
          </OrdiloSheet>

          <ConfirmDialog
            confirmLabel="Löschen"
            loading={deleting}
            loadingLabel="Wird gelöscht …"
            message="Das Gespräch wird für die ganze Familie gelöscht. Eure Dokumente bleiben unberührt."
            onCancel={() => setDeleteCandidate(null)}
            onConfirm={() => void removeConversation()}
            title="Gespräch löschen?"
            visible={deleteCandidate !== null}
          />
        </Screen>
      </BottomSheetModalProvider>
      {consentSheet}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  topbar: {
    alignItems: "center",
    borderBottomColor: colors.mistLight,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: spacing.sm,
    minHeight: 64,
    paddingBottom: spacing.xs,
    paddingHorizontal: 0,
  },
  back: {
    alignItems: "center",
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  topCopy: { flex: 1, gap: 1, minWidth: 0 },
  topTitle: { color: colors.graphite, ...typography.display },
  topSubtitle: { color: colors.mistDark, ...typography.label },
  topAvatar: {
    alignItems: "center",
    backgroundColor: colors.washSageSoft,
    borderRadius: radii.pill,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  content: {
    flexGrow: 1,
    gap: spacing.md,
    paddingBottom: spacing.md,
    paddingHorizontal: 0,
  },
  assistantBlock: { gap: spacing.xs },
  dayDivider: {
    alignItems: "center",
    paddingVertical: spacing.xs,
  },
  dayDividerText: {
    backgroundColor: colors.sand,
    borderRadius: radii.pill,
    color: colors.mistDark,
    overflow: "hidden",
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    ...typography.label,
  },
  empty: {
    alignItems: "center",
    flexGrow: 1,
    paddingBottom: spacing.lg,
  },
  welcomeCopy: {
    alignItems: "center",
    gap: spacing.sm,
    marginTop: -spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  emptyHeading: {
    ...typography.display,
    color: colors.harborBlueDarker,
    fontSize: 20,
    lineHeight: 26,
    textAlign: "center",
  },
  emptyText: {
    color: colors.mistDark,
    maxWidth: 310,
    textAlign: "center",
    ...typography.timestamp,
  },
  starterScroller: { flexGrow: 0 },
  starterRow: {
    flexDirection: "row",
    gap: spacing.sm,
    minHeight: 44,
  },
  starterPill: {
    alignItems: "center",
    backgroundColor: colors.harborTint,
    borderColor: colors.harborLine,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    maxWidth: 300,
    minHeight: 44,
    paddingHorizontal: 14,
  },
  starterText: { color: colors.harborBlueDarker, flexShrink: 1, ...typography.title },
  recentWhen: { color: colors.mistDark, ...typography.label },
  recentBlock: {
    gap: spacing.sm,
    marginTop: spacing.xl,
    width: "100%",
  },
  historySheet: {
    paddingBottom: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  historyList: { backgroundColor: colors.warmWhite },
  historyDelete: {
    alignItems: "center",
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  composerSafeArea: {
    backgroundColor: colors.warmWhite,
    gap: spacing.xs,
    paddingTop: spacing.sm,
  },
  voiceError: { color: colors.destructive, ...typography.label },
  voiceErrorBlock: { gap: spacing.xs },
  voiceErrorAction: {
    alignSelf: "flex-start",
    minHeight: 44,
    justifyContent: "center",
  },
  voiceErrorActionText: {
    color: colors.harborBlue,
    ...typography.title,
  },
  pressed: { opacity: 0.76 },
});
