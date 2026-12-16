"use client";

import { submitTask } from "@/lib/actions/client";
import {
  useState,
  useCallback,
  useRef,
  useMemo,
} from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Plus, MessageSquare, Trash2, ChevronDown, RefreshCw, Reply, X } from "lucide-react";
import { OrdiloMascot } from "@/components/ordilo/mascot";
import { useAiConsent } from "@/lib/ai/consent-context";
import { useActiveSearch } from "@/lib/search/active-search-context";
import { useDocumentViewer } from "@/lib/scan/scan-context";
import {
  type ChatAction,
  type ChatFeedbackReason,
  type ChatResponseState,
  type ChatSource,
  type ChatSuggestion,
  type AnswerCard as AnswerCardData,
} from "@/lib/schemas/chat";
import {
  buildAssistantHistoryContext,
  buildPersonalChatPrompts,
  getChatActionTarget,
  MAX_CLIENT_CHAT_HISTORY_CONTENT,
  MAX_CLIENT_CHAT_HISTORY_MESSAGES,
  parseChatWireEvent,
  splitChatNdjsonChunk,
  retireTaskCard,
} from "@ordilo/chat-contract";
import { DOCUMENT_TYPE_LABELS } from "@/lib/schemas/extraction";
import { useMountEffect } from "@/lib/hooks/use-mount-effect";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { MessageBubble, messageToPlainText, type ChatMessage } from "./message-bubble";
import { LiveConversationPanel } from "./live-conversation-panel";
import {
  FilterChips,
  type FilterType,
  type ActiveFilter,
} from "./filter-chips";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DocumentMetadata {
  id: string;
  title: string | null;
  category: string | null;
  document_type: string | null;
  persons: string[];
}

export interface InitialMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: ChatSource[];
  card?: AnswerCardData;
  actions?: ChatAction[];
  feedback?: "positive" | "negative" | null;
  responseState?: ChatResponseState;
  suggestion?: ChatSuggestion | null;
}

export interface ConversationSummary {
  id: string;
  title: string | null;
  updated_at: string;
}

export interface SucheClientProps {
  familyId: string;
  familyName: string;
  members: Array<{ id: string; name: string }>;
  documents: DocumentMetadata[];
  upcomingTaskTitle?: string | null;
  initialQuery?: string;
  conversationId?: string;
  initialMessages?: InitialMessage[];
  conversations?: ConversationSummary[];
  /** Open the chat history dropdown immediately (from a `?history=1` deep link). */
  initialShowHistory?: boolean;
  /** Paid GPT Live access resolved on the server. */
  liveConversationPremium?: boolean;
}

/** Max length of a quoted excerpt shown in the composer preview and the reply bubble. */
const QUOTE_EXCERPT_MAX_LENGTH = 200;

function truncateQuote(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > QUOTE_EXCERPT_MAX_LENGTH
    ? `${trimmed.slice(0, QUOTE_EXCERPT_MAX_LENGTH)}…`
    : trimmed;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function SucheClient({
  familyId,
  members,
  documents,
  upcomingTaskTitle = null,
  initialQuery = "",
  initialMessages = [],
  conversationId: initialConversationId = "",
  conversations: initialConversations = [],
  initialShowHistory = false,
  liveConversationPremium = false,
}: SucheClientProps) {
  const router = useRouter();
  const { openDocument } = useDocumentViewer();

  // --- Chat state (plain fetch + NDJSON stream, no AI SDK client) ---
  const [messages, setMessages] = useState<ChatMessage[]>(
    initialMessages.map((m) => ({
      id: m.id,
      dbId: m.id,
      role: m.role,
      content: m.content,
      sources: m.sources,
      card: m.card,
      actions: m.actions ?? [],
      feedback: m.feedback ?? null,
      suggestion: m.suggestion ?? null,
      responseState: m.responseState ?? "answered",
    })),
  );
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  // Read here rather than next to setActiveHandler below: handleSubmit
  // reports the streaming state through setBusy, so it must be in scope
  // before that callback is defined.
  const { setActiveHandler, setBusy } = useActiveSearch();
  const { ensureAiConsent } = useAiConsent();

  const [isLoading, setIsLoading] = useState(false);
  const [liveActive, setLiveActive] = useState(false);
  const [error, setError] = useState(false);
  const [rateLimitError, setRateLimitError] = useState<string | null>(null);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState(initialConversationId);
  const [conversations, setConversations] = useState<ConversationSummary[]>(initialConversations);
  const [showChatList, setShowChatList] = useState(initialShowHistory);
  const [quotedMessage, setQuotedMessage] = useState<{ text: string } | null>(null);
  const handleLiveActiveChange = useCallback(
    (active: boolean) => {
      setLiveActive(active);
      setBusy(active || isLoading);
    },
    [isLoading, setBusy],
  );
  const exampleQueries = useMemo(
    () =>
      buildPersonalChatPrompts({
        members,
        recentDocumentTitle: documents[0]?.title,
        upcomingTaskTitle,
      }),
    [documents, members, upcomingTaskTitle],
  );

  // --- Last query for retry on error ---
  const lastQueryRef = useRef<string>("");
  const lastOperationIdRef = useRef<string>("");

  // --- Filter state ---
  const [activeFilters, setActiveFilters] = useState<ActiveFilter[]>([]);

  // --- Auto-scroll ref ---
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // -------------------------------------------------------------------------
  // Current result set (latest assistant message sources)
  // -------------------------------------------------------------------------

  const currentResultDocIds = useMemo(() => {
    const lastAi = [...messages]
      .reverse()
      .find((m) => m.role === "assistant");
    return new Set(lastAi?.sources?.map((s) => s.document_id) ?? []);
  }, [messages]);

  const hasResults = currentResultDocIds.size > 0;

  // -------------------------------------------------------------------------
  // Filter chip computation
  // -------------------------------------------------------------------------

  const facets = useMemo(() => {
    const personsInResults = new Set<string>();
    const categories = new Set<string>();
    const docTypes = new Set<string>();

    for (const doc of documents) {
      if (!currentResultDocIds.has(doc.id)) continue;
      for (const person of doc.persons) {
        if (person.trim()) personsInResults.add(person);
      }
      if (doc.category?.trim()) categories.add(doc.category.trim());
      if (doc.document_type?.trim()) docTypes.add(doc.document_type.trim());
    }

    const personChips = members
      .filter((m) => personsInResults.has(m.name))
      .map((m) => ({ value: m.name, label: m.name }));

    const categoryChips = [...categories].sort().map((c) => ({
      value: c,
      label: c,
    }));

    const docTypeChips = [...docTypes].sort().map((dt) => ({
      value: dt,
      label: DOCUMENT_TYPE_LABELS[dt as keyof typeof DOCUMENT_TYPE_LABELS] ?? dt,
    }));

    return { personChips, categoryChips, docTypeChips };
  }, [members, documents, currentResultDocIds]);

  // -------------------------------------------------------------------------
  // Stale filter reconciliation — derived inline (Rule 1: derive state)
  // -------------------------------------------------------------------------
  const effectiveFilters = useMemo(() => {
    if (activeFilters.length === 0) return activeFilters;
    const validKeys = new Set<string>();
    for (const chip of facets.personChips) {
      validKeys.add(`person::${chip.value.toLowerCase()}`);
    }
    for (const chip of facets.categoryChips) {
      validKeys.add(`category::${chip.value.toLowerCase()}`);
    }
    for (const chip of facets.docTypeChips) {
      validKeys.add(`document_type::${chip.value.toLowerCase()}`);
    }
    return activeFilters.filter((f) =>
      validKeys.has(`${f.type}::${f.value.toLowerCase()}`),
    );
  }, [activeFilters, facets]);

  // -------------------------------------------------------------------------
  // Source card filtering
  // -------------------------------------------------------------------------

  const passesFilters = useCallback(
    (docId: string): boolean => {
      if (effectiveFilters.length === 0) return true;
      const doc = documents.find((d) => d.id === docId);
      if (!doc) return false;
      return effectiveFilters.every((filter) => {
        if (filter.type === "person") {
          return doc.persons.some(
            (p) => p.toLowerCase() === filter.value.toLowerCase(),
          );
        }
        if (filter.type === "category") {
          return doc.category?.toLowerCase() === filter.value.toLowerCase();
        }
        if (filter.type === "document_type") {
          return (
            doc.document_type?.toLowerCase() === filter.value.toLowerCase()
          );
        }
        return true;
      });
    },
    [effectiveFilters, documents],
  );

  const toggleFilter = useCallback(
    (type: FilterType, value: string, label: string) => {
      setActiveFilters((prev) => {
        const existing = prev.find(
          (f) => f.type === type && f.value === value,
        );
        if (existing) {
          return prev.filter((f) => !(f.type === type && f.value === value));
        }
        return [
          ...prev.filter((f) => f.type !== type),
          { type, value, label },
        ];
      });
    },
    [],
  );

  const clearAllFilters = useCallback(() => {
    setActiveFilters([]);
  }, []);

  // -------------------------------------------------------------------------
  // Conversation management
  // -------------------------------------------------------------------------

  const chatAbortRef = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const detachTurn = useCallback(() => {
    generation.current++;
    const active = chatAbortRef.current;
    chatAbortRef.current = null;
    active?.abort();
  }, []);
  useMountEffect(() => detachTurn);

  const handleNewChat = useCallback(() => {
    detachTurn();
    setIsLoading(false);
    setBusy(liveActive);
    setQuotedMessage(null);
    lastQueryRef.current = "";
    lastOperationIdRef.current = "";
    setShowChatList(false);
    // Reset chat state so the empty state shows immediately
    setMessages([]);
    setActiveConversationId("");
    setError(false);
    setRateLimitError(null);
    setStreamingId(null);
    setActiveFilters([]);
    // Clear the URL so the server also knows we're on a new chat
    if (window.location.search.includes("chat=")) {
      router.push("/suche");
    }
  }, [router, detachTurn, setBusy, liveActive]);

  const handleSelectChat = useCallback((chatId: string) => {
    setShowChatList(false);
    if (chatId === activeConversationId) return;
    detachTurn();
    setIsLoading(false);
    setStreamingId(null);
    setBusy(liveActive);
    router.push(`/suche?chat=${chatId}`);
  }, [router, activeConversationId, detachTurn, setBusy, liveActive]);

  const handleDeleteChat = useCallback(async (chatId: string) => {
    try {
      await fetch(`/api/conversations/${chatId}`, { method: "DELETE" });
      setConversations((prev) => prev.filter((c) => c.id !== chatId));
      // If we deleted the active conversation, go to new chat
      if (chatId === activeConversationId) {
        handleNewChat();
      }
    } catch {
      // Silent fail — user can retry
    }
  }, [activeConversationId, handleNewChat]);

  // -------------------------------------------------------------------------
  // Auto-scroll — ResizeObserver on the messages container (Rule 4: DOM
  // integration). Observes DOM size changes directly instead of syncing
  // with React state via dependency arrays.
  // -------------------------------------------------------------------------
  const followAnswerRef = useRef(true);
  // A new conversation mounts a fresh list. Observe each list for its lifetime.
  const observeMessages = useCallback((container: HTMLDivElement | null) => {
    if (!container) return;
    const observer = new ResizeObserver(() => {
      if (followAnswerRef.current) messagesEndRef.current?.scrollIntoView({ block: "end", behavior: "instant" });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // -------------------------------------------------------------------------
  // Submit handler — streaming fetch to /api/chat (NDJSON)
  // -------------------------------------------------------------------------

  const handleSubmit = useCallback(
    async (
      query: string,
      repairRequest?: {
        message: ChatMessage;
        reasons: ChatFeedbackReason[];
        comment: string;
      },
      retryOperationId?: string,
    ) => {
      if (!query.trim() || isLoading) return null;
      // Apple 5.1.2(i): the question and its document context go to
      // OpenAI — collect the explicit consent before the turn exists.
      const current = generation.current;
      if (!(await ensureAiConsent()) || current !== generation.current || chatAbortRef.current) return null;
      const turn = ++generation.current;

      setError(false);
      setRateLimitError(null);
      followAnswerRef.current = true;
      let receivedReady = false;
      const chatAbort = new AbortController();
      chatAbortRef.current = chatAbort;
      setIsLoading(true);
      setBusy(true);
      const operationId = retryOperationId ?? crypto.randomUUID();
      if (!repairRequest) {
        lastQueryRef.current = query;
        lastOperationIdRef.current = operationId;
      }

      // Consume the pending quote (if any) — it applies to this one turn.
      const retry = retryOperationId ? messagesRef.current.at(-1) : undefined;
      const retrying = retry?.role === "user" && retry.content === query;
      const quoted = retrying ? (retry.quotedText ? { text: retry.quotedText } : null) : quotedMessage;
      if (!retrying) setQuotedMessage(null);

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: query,
        sources: [],
        actions: [],
        suggestion: null,
        responseState: "answered",
        quotedText: quoted?.text,
      };

      const aiMsgId = `ai-${Date.now()}`;
      const aiMsg: ChatMessage = {
        id: repairRequest?.message.id ?? aiMsgId,
        dbId: repairRequest?.message.dbId ?? null,
        role: "assistant",
        content: "",
        sources: [],
        actions: [],
      };

      if (repairRequest) {
        setMessages((prev) =>
          prev.map((message) =>
            message.id === repairRequest.message.id ? aiMsg : message,
          ),
        );
      } else {
        setMessages((prev) => retrying ? [...prev, aiMsg] : [...prev, userMsg, aiMsg]);
      }
      setStreamingId(aiMsg.id);

      // Build history from messages before this query.
      // Include source context so the model knows which documents were
      // found in previous turns — enables follow-up questions like
      // "Welche davon hat Fristen?" without re-searching.
      const history = (retrying ? messagesRef.current.slice(0, -1) : messagesRef.current)
        .slice(-MAX_CLIENT_CHAT_HISTORY_MESSAGES)
        .map((m) => {
        const entry: { role: string; content: string } = {
          role: m.role,
          content: m.content,
        };
        if (m.role === "assistant") {
          entry.content = buildAssistantHistoryContext({
            text: m.content,
            sources: m.sources ?? [],
            card: m.card,
          });
        }
        entry.content = entry.content.slice(0, MAX_CLIENT_CHAT_HISTORY_CONTENT);
        return entry;
        });

      // The model sees the quoted excerpt inline so a follow-up like "und
      // welche Frist gilt dafür?" resolves against it — the chat bubble
      // itself renders the quote and the plain query separately.
      const messageForModel = quoted
        ? `> ${quoted.text}\n\n${query}`
        : query;

      // Hoisted so the recovery branch after a post-ready disconnect can
      // return the answer that is already complete on screen.
      let accumulatedText = "";

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          signal: chatAbort.signal,
          headers: { "Content-Type": "application/json", "x-ordilo-task-cards": "2" },
          body: JSON.stringify({
            message: messageForModel,
            display_message: query,
            capabilities: ["web_source_urls"],
            family_id: familyId,
            operation_id: operationId,
            history,
            conversation_id: activeConversationId || undefined,
            ...(repairRequest?.message.dbId
              ? {
                  repair: {
                    message_id: repairRequest.message.dbId,
                    reasons: repairRequest.reasons,
                    ...(repairRequest.comment
                      ? { comment: repairRequest.comment }
                      : {}),
                  },
                }
              : {}),
          }),
        });

        if (turn !== generation.current) return null;
        if (!res.ok) {
          const errorBody = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          if (turn !== generation.current) return null;
          // Remove the empty AI placeholder so the user doesn't see a
          // blank bubble alongside the error message.
          setMessages((prev) =>
            repairRequest
              ? prev.map((message) =>
                  message.id === repairRequest.message.id
                    ? repairRequest.message
                    : message,
                )
              : prev.filter((message) => message.id !== aiMsg.id),
          );
          if (res.status === 429) {
            setRateLimitError(
              errorBody?.error ??
                "Du hast heute viele Fragen gestellt. Das Tageslimit ist erreicht — bitte morgen weiter.",
            );
          } else {
            setError(true);
          }
          setStreamingId(null);
          if (repairRequest) {
            throw new Error("Chat repair request failed");
          }
          return null;
        }

        const reader = res.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let receivedDone = false;
        let receivedError = false;

        for (;;) {
          const { done, value } = await reader.read();
          if (turn !== generation.current) return null;
          chatAbort.signal.throwIfAborted();
          if (done && !buffer.trim()) break;

          const chunk = splitChatNdjsonChunk(
            buffer,
            done ? "\n" : decoder.decode(value, { stream: true }),
          );
          buffer = chunk.rest;

          for (const line of chunk.lines) {
            try {
              const event = parseChatWireEvent(JSON.parse(line));
              if (!event) continue;
              if (event.type === "text") {
                accumulatedText += event.content;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === aiMsg.id
                      ? { ...m, content: accumulatedText }
                      : m,
                  ),
                );
              } else if (event.type === "replace") {
                // The server retracts or corrects what was streamed for
                // this message so far — preamble on the way to a tool
                // call, or a guardrail rewrite — so replace, don't append.
                accumulatedText =
                  event.content;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === aiMsg.id
                      ? { ...m, content: accumulatedText }
                      : m,
                  ),
                );
              } else if (event.type === "tool") {
                // Real tool activity, so the progress list can stop
                // inventing steps on a timer.
                const toolName = event.toolName;
                const state = event.state;
                setMessages((prev) =>
                  prev.map((m) => {
                    if (m.id !== aiMsg.id) return m;
                    const calls = [...(m.toolCalls ?? [])];
                    if (state === "start") {
                      calls.push({ toolName, state, documentTitle: event.documentTitle });
                    } else {
                      // Close the most recent open call for this tool.
                      for (let i = calls.length - 1; i >= 0; i--) {
                        if (calls[i].toolName === toolName && calls[i].state === "start") {
                          calls[i] = { toolName, state, documentCount: event.documentCount };
                          break;
                        }
                      }
                    }
                    return { ...m, toolCalls: calls };
                  }),
                );
              } else if (event.type === "card") {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === aiMsg.id
                      ? {
                          ...m,
                          card: event.card as unknown as AnswerCardData,
                        }
                      : m,
                  ),
                );
              } else if (event.type === "sources") {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === aiMsg.id
                      ? { ...m, sources: event.sources }
                      : m,
                  ),
                );
              } else if (event.type === "suggestion") {
                setMessages((prev) =>
                  prev.map((message) =>
                    message.id === aiMsg.id
                      ? { ...message, suggestion: event.suggestion }
                      : message,
                  ),
                );
              } else if (event.type === "response_state") {
                setMessages((prev) =>
                  prev.map((message) =>
                    message.id === aiMsg.id
                      ? { ...message, responseState: event.state }
                      : message,
                  ),
                );
              } else if (event.type === "confirmation") {
                const action: ChatAction = {
                  ...event.action,
                  state: "ready",
                };
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === aiMsg.id
                      ? {
                          ...m,
                          actions: m.actions.some(
                            (current) => current.id === action.id,
                          )
                            ? m.actions
                            : [...m.actions, action],
                        }
                      : m,
                  ),
                );
              } else if (event.type === "conversation") {
                // Conversation ID from the server — update URL and state
                const newId = event.conversationId;
                if (newId && newId !== activeConversationId) {
                  setActiveConversationId(newId);
                  // Update URL without full reload
                  const url = new URL(window.location.href);
                  url.searchParams.set("chat", newId);
                  window.history.replaceState({}, "", url.toString());
                  // Add to conversation list if new
                  if (!conversations.find((c) => c.id === newId)) {
                    setConversations((prev) => [
                      { id: newId, title: query.substring(0, 50) + (query.length > 50 ? "…" : ""), updated_at: new Date().toISOString() },
                      ...prev,
                    ]);
                  }
                }
              } else if (event.type === "message_saved") {
                setMessages((prev) =>
                  prev.map((message) =>
                    message.id === aiMsg.id
                      ? { ...message, dbId: event.messageId, saveWarning: false }
                      : message,
                  ),
                );
              } else if (event.type === "persistence_warning") {
                setMessages((prev) => prev.map((message) => message.id === aiMsg.id ? { ...message, saveWarning: true } : message));
              } else if (event.type === "answer_ready") {
                receivedReady = true;
                // Let persistence finish even if the user opens a new chat.
                chatAbortRef.current = null;
                setStreamingId(null);
              } else if (event.type === "done") {
                receivedDone = true;
              } else if (event.type === "error") {
                receivedError = true;
              }
            } catch {
              // Ignore partial/unparseable lines.
            }
          }
          if (done) break;
        }
        if (!receivedDone || receivedError) {
          throw new Error("Chat stream incomplete");
        }
        return accumulatedText.trim() || null;
      } catch (streamError) {
        if (turn !== generation.current) return null;
        if (receivedReady && !repairRequest) {
          setMessages((prev) => prev.map((message) => message.id === aiMsg.id ? { ...message, saveWarning: !message.dbId } : message));
          // The answer on screen is already complete; only the final
          // bookkeeping event was lost. Live must speak this answer
          // instead of its misunderstanding fallback.
          return accumulatedText.trim() || null;
        }
        if (chatAbort.signal.aborted) {
          setMessages((prev) => prev.map((item) => item.id !== aiMsg.id ? item : repairRequest ? repairRequest.message : ({
            ...item, content: "Antwort gestoppt.", sources: [], card: undefined, responseState: undefined,
          })));
          if (repairRequest) throw streamError;
          return null;
        }
        // Network error or stream interrupted — remove the empty AI
        // placeholder so the user doesn't see a blank bubble.
        setMessages((prev) =>
          repairRequest
            ? prev.map((message) =>
                message.id === repairRequest.message.id
                  ? repairRequest.message
                  : message,
              )
            : prev.filter((message) => message.id !== aiMsg.id),
        );
        setError(true);
        if (repairRequest) throw streamError;
        return null;
      } finally {
        if (turn === generation.current) {
          chatAbortRef.current = null;
          setStreamingId(null);
          setIsLoading(false);
          setBusy(liveActive);
        }
      }
    },
    [familyId, isLoading, liveActive, activeConversationId, conversations, setBusy, quotedMessage, ensureAiConsent],
  );

  // -------------------------------------------------------------------------
  // Register the live submit handler with the global topbar (VAL-NAV): a
  // query typed into the topbar from anywhere lands in THIS conversation
  // instead of navigating away and losing thread continuity. Plain ref
  // write during render (Rule 4/5: mirrors handleSubmitRef below), cleared
  // on unmount so the topbar falls back to redirect-based search.
  // -------------------------------------------------------------------------
  setActiveHandler(handleSubmit);
  useMountEffect(() => {
    setActiveHandler(handleSubmit);
    return () => {
      setActiveHandler(null);
      setBusy(false);
    };
  });


  // -------------------------------------------------------------------------
  // Auto-submit initial query (Rule 4: mount-only external sync)
  // -------------------------------------------------------------------------
  const handleSubmitRef = useRef(handleSubmit);
  handleSubmitRef.current = handleSubmit;
  useMountEffect(() => {
    // The generation check after consent ignores a discarded Strict Mode mount.
    if (initialQuery) {
      void handleSubmitRef.current(initialQuery);
    }
  });

  // -------------------------------------------------------------------------
  // Source card click — open the shared document detail sheet in place
  // -------------------------------------------------------------------------

  const handleSourceCardClick = useCallback(
    (documentId: string) => {
      void openDocument(documentId);
    },
    [openDocument],
  );

  const updateAction = useCallback(
    (
      messageId: string,
      actionId: string,
      update: (action: ChatAction) => ChatAction,
    ) => {
      setMessages((previous) =>
        previous.map((message) =>
          message.id === messageId
            ? {
                ...message,
                actions: message.actions.map((action) =>
                  action.id === actionId ? update(action) : action,
                ),
              }
            : message,
        ),
      );
    },
    [],
  );

  const runAction = useCallback(
    async (
      messageId: string,
      action: ChatAction,
      mode: "confirm" | "undo",
    ) => {
      updateAction(messageId, action.id, (current) => ({
        ...current,
        state: mode === "confirm" ? "confirming" : "undoing",
        error: undefined,
      }));

      const proposal = mode === "undo" ? action.undo : action;
      if (!proposal) return;

      try {
        let body: { result?: { task_id?: string }; error?: unknown } = {};
        if (action.id.startsWith("task-v2:")) {
          if (mode === "undo") {
            const result = await submitTask({ status: "open" }, String(proposal.args.task_id), undefined, action.id.slice(8));
            if (result.error) throw new Error("Rückgängig machen hat nicht geklappt.");
          } else {
            const result = await decideTask(action.id, "confirm");
            if (result.state !== "completed") throw new Error("Bitte lass dir einen neuen Vorschlag machen.");
            body = { result: { task_id: result.taskId } };
          }
        } else {
          const response = await fetch("/api/chat/actions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              family_id: familyId,
              action_id: proposal.id,
              tool_name: proposal.toolName,
              args: proposal.args,
            }),
          });
          body = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(
              typeof body.error === "string"
                ? body.error
                : "Das hat nicht geklappt. Bitte nochmal versuchen.",
            );
          }

        }
        const targetResult = body.result;
        updateAction(messageId, action.id, (current) => {
          if (mode === "undo") return { ...current, state: "undone" };

          const taskId =
            current.toolName === "mark_task_done" &&
            typeof targetResult?.task_id === "string"
              ? targetResult.task_id
              : null;
          return {
            ...current,
            state: "confirmed",
            // What was created, so the card can link straight to it.
            target:
              getChatActionTarget(current.toolName, targetResult) ?? undefined,
            undo: taskId
              ? {
                  id: `${current.id}-undo`,
                  toolName: "update_task",
                  args: { task_id: taskId, status: "open" },
                }
              : undefined,
          };
        });
      } catch (error) {
        updateAction(messageId, action.id, (current) => ({
          ...current,
          state: "error",
          error:
            error instanceof Error
              ? error.message
              : "Das hat nicht geklappt. Bitte nochmal versuchen.",
        }));
      }
    },
    [familyId, updateAction],
  );

  const handleActionConfirm = useCallback(
    (messageId: string, actionId: string) => {
      const action = messagesRef.current
        .find((message) => message.id === messageId)
        ?.actions.find((candidate) => candidate.id === actionId);
      if (action) void runAction(messageId, action, "confirm");
    },
    [runAction],
  );

  const handleActionUndo = useCallback(
    (messageId: string, actionId: string) => {
      const action = messagesRef.current
        .find((message) => message.id === messageId)
        ?.actions.find((candidate) => candidate.id === actionId);
      if (action?.undo) void runAction(messageId, action, "undo");
    },
    [runAction],
  );

  /**
   * Where a confirmed action leads. A document or note opens in the
   * viewer right here — no reason to leave the conversation for it;
   * everything else is a real place in the app.
   */
  const handleActionOpenTarget = useCallback(
    (action: ChatAction) => {
      const target = action.target;
      if (!target) return;
      switch (target.kind) {
        case "event":
          router.push(`/aufgaben?tab=planer&event=${target.id}`);
          return;
        case "task":
          router.push(`/aufgaben?task=${target.id}`);
          return;
        case "document":
        case "note":
          void openDocument(target.id);
          return;
        case "collection":
          router.push(`/sammlungen/${target.id}`);
          return;
        case "contact":
          router.push(`/dokumente?tab=kontakte&kontakt=${target.id}`);
          return;
        case "member":
          router.push("/familie");
          return;
      }
    },
    [openDocument, router],
  );

  const handleActionDismiss = useCallback(
    (messageId: string, actionId: string) => {
      if (actionId.startsWith("task-v2:")) {
        void decideTask(actionId, "reject").then(result => {
          if (result.state === "rejected" || result.state === "expired") {
            updateAction(messageId, actionId, current => ({ ...current, state: "dismissed" }));
          }
        }).catch(() => updateAction(messageId, actionId, current => ({
          ...current, state: "error", error: "Ablehnen hat nicht geklappt.",
        })));
        return;
      }
      updateAction(messageId, actionId, (action) => ({
        ...action,
        state: "dismissed",
      }));
    },
    [updateAction],
  );

  const handleActionAdjust = useCallback(async (
    message: ChatMessage,
    action: ChatAction,
  ) => {
    if (action.id.startsWith("task-v2:")) {
      const retired = await retireTaskCard(action.id, decideTask);
      if (!retired) {
        updateAction(message.id, action.id, a => ({ ...a, state: "error", error: "Bitte lade den Chat neu." }));
        return;
      }
      updateAction(message.id, action.id, a => ({ ...a, state: "dismissed" }));
    }
    const title =
      typeof action.args.title === "string"
        ? action.args.title
        : typeof action.args.note_title === "string"
          ? action.args.note_title
          : action.toolName === "mark_task_done" &&
              typeof action.args.task_title === "string"
            ? action.args.task_title
          : "diesen Vorschlag";
    setQuotedMessage({
      text: `Vorschlag von Ordilo: ${title}`,
    });
  }, [updateAction]);

  // -------------------------------------------------------------------------
  // Quote a message — the excerpt shows above the composer until the next
  // message is sent (or the user clears it), so a follow-up question can
  // refer back to a specific earlier answer.
  // -------------------------------------------------------------------------

  const handleQuoteMessage = useCallback((message: ChatMessage) => {
    setQuotedMessage({ text: truncateQuote(messageToPlainText(message)) });
  }, []);

  const handleRepairAnswer = useCallback(
    async (
      message: ChatMessage,
      reasons: ChatFeedbackReason[],
      comment: string,
    ) => {
      const targetIndex = messages.findIndex(
        (candidate) => candidate.id === message.id,
      );
      const userMessage = messages
        .slice(0, targetIndex)
        .reverse()
        .find((candidate) => candidate.role === "user");
      if (!message.dbId || !userMessage) {
        throw new Error("Die Antwort kann gerade nicht verbessert werden.");
      }
      await handleSubmit(userMessage.content, {
        message,
        reasons,
        comment,
      });
    },
    [handleSubmit, messages],
  );

  // -------------------------------------------------------------------------
  // Example query click — submits straight away. The search bar itself now
  // lives outside this component (the global bottom composer, uniform
  // across every route — VAL-NAV), so there's no local input left to
  // animate a "typing" preview into.
  // -------------------------------------------------------------------------

  const handleExampleClick = useCallback(
    (query: string) => {
      void handleSubmit(query);
    },
    [handleSubmit],
  );
  const handleSuggestionClick = useCallback(
    (prompt: string) => {
      void handleSubmit(prompt);
    },
    [handleSubmit],
  );

  // -------------------------------------------------------------------------
  // Derived state
  // -------------------------------------------------------------------------

  const hasMessages = messages.length > 0;
  const latestRepairableMessageId = isLoading
    ? null
    : messages
        .slice()
        .reverse()
        .find((message) => message.role === "assistant" && message.dbId)?.id ??
      null;
  const hasFacets =
    hasResults &&
    (facets.personChips.length > 0 ||
      facets.categoryChips.length > 0 ||
      facets.docTypeChips.length > 0);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="mb-2 flex flex-wrap items-center gap-2 rounded-ordilo-sm border border-border bg-[var(--surface-story)] p-1.5">
        <button
          type="button"
          onClick={() => setShowChatList(!showChatList)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-ordilo-sm px-2 py-1.5 text-left transition-colors hover:bg-card focus-ring sm:max-w-[42%]"
          aria-label="Chat-Historie öffnen"
          data-testid="chat-history-toggle"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-ordilo-sm bg-card text-[var(--petrol)]">
            <MessageSquare className="size-3.5" aria-hidden="true" />
          </span>
          <span className="truncate text-sm font-medium text-foreground">
            {conversations.find((c) => c.id === activeConversationId)?.title ||
              "Neuer Chat"}
          </span>
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform duration-200",
              showChatList && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>

        {hasFacets && (
          <FilterChips
            facets={facets}
            activeFilters={activeFilters}
            onToggle={toggleFilter}
            onClearAll={clearAllFilters}
          />
        )}

        <LiveConversationPanel
          familyId={familyId}
          premium={liveConversationPremium}
          onTurn={(transcript) => handleSubmit(transcript)}
          onError={(message) => toast.error(message)}
          onActiveChange={handleLiveActiveChange}
          disabled={isLoading}
        />

        <button
          type="button"
          onClick={handleNewChat}
          className="ml-auto flex size-9 shrink-0 items-center justify-center gap-1.5 rounded-ordilo-sm bg-[var(--petrol)] text-sm font-medium text-white transition-colors hover:bg-[var(--petrol-dark)] focus-ring sm:w-auto sm:px-3"
          aria-label="Neuer Chat"
          data-testid="new-chat-button"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Neuer Chat</span>
        </button>
      </div>

      {/* Chat history dropdown — floating panel. Bounded by top AND bottom
          (not just a max-height guess) so it can never grow past its own
          container and overlap the fixed composer bar below it — its own
          scrollbar takes over once the list doesn't fit. */}
      {showChatList && (
        <div
          className="absolute inset-x-2 top-10 bottom-2 z-50 overflow-y-auto rounded-ordilo-sm border border-border/60 bg-background shadow-lg animate-in fade-in-0 slide-in-from-top-1"
          data-testid="chat-list-dropdown"
        >
          {/* Click-outside overlay */}
          <div
            className="fixed inset-0 -z-10"
            onClick={() => setShowChatList(false)}
          />
          <ChatList
            conversations={conversations}
            activeId={activeConversationId}
            onSelect={handleSelectChat}
            onDelete={handleDeleteChat}
          />
        </div>
      )}

      {/* Chat area */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          className="min-h-0 flex-1 overflow-y-auto"
          aria-live="polite"
          aria-label="Konversation"
          onScroll={(event) => {
            const element = event.currentTarget;
            followAnswerRef.current = element.scrollHeight - element.clientHeight - element.scrollTop < 80;
          }}
        >
          {!hasMessages && !isLoading ? (
            <EmptyState
              exampleQueries={exampleQueries}
              onExampleClick={handleExampleClick}
            />
          ) : (
            <div ref={observeMessages} className="space-y-4 py-2">
              {messages.map((message) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  isStreaming={message.id === streamingId}
                  passesFilters={passesFilters}
                  onSourceCardClick={handleSourceCardClick}
                  onQuote={handleQuoteMessage}
                  onRepair={
                    message.id === latestRepairableMessageId
                      ? handleRepairAnswer
                      : undefined
                  }
                  onSuggestionClick={handleSuggestionClick}
                  onActionConfirm={handleActionConfirm}
                  onActionDismiss={handleActionDismiss}
                  onActionAdjust={handleActionAdjust}
                  onActionUndo={handleActionUndo}
                  onActionOpenTarget={handleActionOpenTarget}
                />
              ))}

              {error && (
                <div className="flex flex-col items-start gap-2 animate-message-in">
                  <div className="flex items-start gap-2">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--petrol)]">
                      <Sparkles
                        className="size-4 text-white"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="max-w-[85%] rounded-ordilo-md rounded-tl-sm border border-destructive/30 bg-card px-4 py-3 shadow-card lg:max-w-full animate-error-shake">
                      <p className="text-sm leading-relaxed text-destructive">
                        Da ist was schiefgegangen. Bitte frag nochmal.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          if (lastQueryRef.current) {
                            void handleSubmitRef.current(
                              lastQueryRef.current,
                              undefined,
                              lastOperationIdRef.current || undefined,
                            );
                          }
                        }}
                        className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--petrol)] transition-colors hover:bg-[var(--petrol)]/10 rounded-ordilo-sm px-2 py-1"
                        aria-label="Frage erneut stellen"
                      >
                        <RefreshCw className="size-3" aria-hidden="true" />
                        Nochmal fragen
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {rateLimitError && (
                <div className="flex flex-col items-start gap-2 animate-message-in">
                  <div className="flex items-start gap-2">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--petrol)]">
                      <Sparkles
                        className="size-4 text-white"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="max-w-[85%] rounded-ordilo-md rounded-tl-sm border border-border bg-card px-4 py-3 shadow-card lg:max-w-full">
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {rateLimitError}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {quotedMessage && (
                <div
                  className="sticky bottom-0 flex items-start gap-2 rounded-ordilo-md border border-border bg-[var(--surface-story)] px-3 py-2 shadow-card animate-in fade-in-0 slide-in-from-bottom-1"
                  data-testid="quoted-message-preview"
                >
                  <Reply className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                    {quotedMessage.text}
                  </p>
                  <button
                    type="button"
                    onClick={() => setQuotedMessage(null)}
                    aria-label="Zitat entfernen"
                    data-testid="quoted-message-clear"
                    className="shrink-0 rounded-ordilo-sm p-1 text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground focus-ring"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              {isLoading && !streamingId && <p role="status" className="text-sm text-muted-foreground">Wird gespeichert …</p>}
              {isLoading && streamingId && <button type="button" className="sticky bottom-2 mx-auto block min-h-11 rounded-full border border-border bg-background px-5 text-sm text-foreground focus-ring" onClick={() => chatAbortRef.current?.abort()}>Antwort stoppen</button>}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ChatList component — grouped, premium sidebar
// ---------------------------------------------------------------------------

function groupConversationsByDate(
  conversations: ConversationSummary[],
): { label: string; items: ConversationSummary[] }[] {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayStart = new Date(todayStart.getTime() - 86400000);
  const weekStart = new Date(todayStart.getTime() - 7 * 86400000);

  const groups: { label: string; items: ConversationSummary[] }[] = [
    { label: "Heute", items: [] },
    { label: "Gestern", items: [] },
    { label: "Diese Woche", items: [] },
    { label: "Früher", items: [] },
  ];

  for (const conv of conversations) {
    const d = new Date(conv.updated_at);
    if (d >= todayStart) {
      groups[0].items.push(conv);
    } else if (d >= yesterdayStart) {
      groups[1].items.push(conv);
    } else if (d >= weekStart) {
      groups[2].items.push(conv);
    } else {
      groups[3].items.push(conv);
    }
  }

  return groups.filter((g) => g.items.length > 0);
}

function ChatList({
  conversations,
  activeId,
  onSelect,
  onDelete,
}: {
  conversations: ConversationSummary[];
  activeId: string;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const groups = groupConversationsByDate(conversations);

  return (
    <div className="flex max-h-[400px] flex-col overflow-y-auto p-1.5">
      {groups.length === 0 ? (
        <p className="px-2.5 py-4 text-xs text-muted-foreground">
          Noch keine Chats.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {groups.map((group) => (
            <div key={group.label}>
              <p className="px-2 py-1 text-xs font-medium text-muted-foreground">
                {group.label}
              </p>
              <div className="flex flex-col">
                {group.items.map((conv) => {
                  const isActive = conv.id === activeId;
                  const title = conv.title || "Neuer Chat";
                  return (
                    // role="button" instead of a real <button> because the
                    // row nests an actual delete <button> (invalid inside a
                    // button) — same pattern as DocumentCard.
                    <div
                      key={conv.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Chat „${title}" öffnen`}
                      aria-current={isActive ? "true" : undefined}
                      className={cn(
                        "group flex items-center gap-2 rounded-ordilo-sm px-2 py-1.5 transition-colors cursor-pointer focus-ring",
                        isActive
                          ? "bg-secondary/50"
                          : "hover:bg-secondary/20",
                      )}
                      onClick={() => onSelect(conv.id)}
                      onKeyDown={(event) => {
                        // The nested delete button activates itself; keys
                        // bubbling up from it must not also select the chat.
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSelect(conv.id);
                        }
                      }}
                      data-testid={`chat-list-item-${conv.id}`}
                    >
                      <p
                        className={cn(
                          "min-w-0 flex-1 truncate text-sm",
                          isActive
                            ? "font-medium text-foreground"
                            : "text-muted-foreground",
                        )}
                      >
                        {title}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDelete(conv.id);
                        }}
                        // Visible and thumb-sized on touch; the old
                        // opacity-0 + group-hover had no touch equivalent, so
                        // deleting a chat was unreachable on a phone.
                        className="flex size-11 shrink-0 items-center justify-center rounded-ordilo-sm text-muted-foreground transition-[color,box-shadow,opacity] duration-150 hover:text-destructive focus-ring sm:size-7 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                        aria-label="Chat löschen"
                      >
                        <Trash2 className="size-4 sm:size-3" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function EmptyState({
  exampleQueries,
  onExampleClick,
}: {
  exampleQueries: string[];
  onExampleClick: (query: string) => void;
}) {
  return (
    <div
      data-testid="suche-empty-state"
      className="flex flex-col items-center px-2 py-8 text-center"
    >
      <div
        className="mb-5 flex size-20 items-center justify-center rounded-full"
        style={{ backgroundColor: "var(--secondary)" }}
        aria-hidden="true"
      >
        <OrdiloMascot
          size={44}
          mood="searching"
          style={{ color: "var(--petrol)" }}
        />
      </div>

      <h2 className="text-lg font-semibold text-foreground">
        Wie kann ich dir helfen?
      </h2>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
        Frag Ordilo zu eurer Familie, zu allgemeinen Themen oder zu aktuellen
        Informationen.
      </p>

      <div className="mt-6 grid w-full grid-cols-1 gap-2.5 stagger-children lg:grid-cols-2">
        {exampleQueries.map((query) => (
          <button
            key={query}
            type="button"
            onClick={() => onExampleClick(query)}
            data-testid="example-query"
            className="flex w-full items-center gap-3 rounded-ordilo-sm bg-[var(--sand)] px-4 py-3 text-left transition-colors hover:bg-[var(--sand-warm)] press-scale focus-ring"
          >
            <Sparkles
              className="size-4 shrink-0"
              style={{ color: "var(--petrol)" }}
              aria-hidden="true"
            />
            <span className="text-sm text-foreground">{query}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

async function decideTask(id: string, decision: "confirm" | "reject") {
  const response = await fetch(`/api/actions/proposals/${encodeURIComponent(id)}/decision`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }),
  });
  if (!response.ok) throw new Error(response.status === 409
    ? "Die Aufgabe hat sich geändert. Bitte frag noch einmal."
    : "Das hat nicht geklappt. Bitte versuch es noch einmal.");
  return response.json() as Promise<{ state: string; taskId?: string }>;
}
