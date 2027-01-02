/**
 * Supabase database types.
 *
 * Manually defined from the migration schema (supabase/migrations/
 * 0001_initial_schema.sql) until full type generation is wired up. Covers
 * all 9 tables, the user_belongs_to_family helper function, the
 * confirm_document RPC function, and the embedding vector column.
 */

// ---------------------------------------------------------------------------
// confirm_document RPC parameter types (passed as JSONB arrays)
// ---------------------------------------------------------------------------

/** A person node to upsert during confirm. */
export type ConfirmRpcPerson = {
  name: string;
  /** Family member UUID (links knowledge node to a family_member), or null. */
  person_id: string | null;
  confidence: number;
};

/** An organization node to upsert during confirm. */
export type ConfirmRpcOrganization = {
  name: string;
  type: string;
  confidence: number;
};

/** A precomputed embedding chunk to insert during confirm. */
export type ConfirmRpcEmbedding = {
  chunk_text: string;
  /** pgvector text format: "[v1,v2,...,v1536]". */
  embedding: string;
  page_number: number;
  chunk_index: number;
  chunk_total: number;
  /** "chunk" for text chunks, "question" for synthetic question embeddings. */
  chunk_type?: string;
};

/** A label embedding for a knowledge graph node (document title, person name, org name). */
export type ConfirmRpcLabelEmbedding = {
  label: string;
  /** pgvector text format: "[v1,v2,...,v1536]". */
  embedding: string;
};

/** An extracted entity to insert (confirmed = true) during confirm. */
export type ConfirmRpcEntity = {
  entity_type: string;
  entity_value: string;
  normalized_value: string | null;
  /** What the value means ("Bereits gezahlt", "Zahlungsfrist"); null when generic. */
  label: string | null;
  /** Amount rows only: value in minor units (1000 = 10,00), so SUM() works. */
  amount_minor?: number | null;
  /** Amount rows only: ISO currency code. */
  currency?: string | null;
  /** Amount rows only: total | paid | outstanding | per_person | recurring | other. */
  amount_kind?: string | null;
  /** Amount rows only: ISO date this amount was paid or is due. */
  value_date?: string | null;
  confidence: number;
  /** Family member UUID for person entities, or null. */
  linked_object_id: string | null;
};

/** A task to insert (confirmed = true) during confirm. */
export type ConfirmRpcTask = {
  title: string;
  /** ISO date string "YYYY-MM-DD", or null. */
  due_date: string | null;
  confidence: number;
};

/**
 * A planner event to create during confirm — a date the user kept checked
 * in the review step's "In den Familienplaner" offer.
 */
export type ConfirmRpcEvent = {
  /** ISO date "YYYY-MM-DD". */
  date: string;
  /** Event title ("Elternabend Kita"). */
  label: string;
};

/** A typed document fact to insert (confirmed = true) during confirm. */
export type ConfirmRpcFact = {
  fact_type: string;
  label: string;
  value: string;
  /** Lowercased, alphanumeric-only version of value (for exact lookup). */
  normalized_value: string;
  confidence: number;
};

/** Result returned by the confirm_document RPC. */
export type ConfirmRpcResult = {
  /** "confirmed" on success, "status_changed" when not in 'analyzed' state. */
  status: "confirmed" | "status_changed";
  /** Present when status === "confirmed". */
  document_id?: string;
  /** Present when status === "confirmed": how many planner events were created. */
  events_created?: number;
};

/** Result of the update_confirmed_document RPC (editing a confirmed document). */
export type UpdateDocumentRpcResult = {
  /** "updated" on success, "status_changed" when not in 'confirmed' state. */
  status: "updated" | "status_changed";
  /** Present when status === "updated". */
  document_id?: string;
};

/** A single row returned by the semantic_search RPC. */
export type SemanticSearchRow = {
  document_id: string;
  title: string | null;
  chunk_text: string;
  /** Cosine similarity score: 1 - (embedding <=> query_embedding), in [0, 1]. */
  score: number;
};

/** A single row returned by the fuzzy_fact_search RPC (trigram lookup). */
export type FuzzyFactSearchRow = {
  document_id: string;
  label: string;
  value: string;
  normalized_value: string;
  confidence: number;
  /** Word similarity of the best matching term, in [0, 1]. */
  similarity: number;
};

/** A single row returned by the lexical_search RPC (full-text search). */
export type LexicalSearchRow = {
  document_id: string;
  title: string | null;
  chunk_text: string;
  /** ts_rank_cd score (unnormalized; used for ranking only). */
  score: number;
};

export type Database = {
  public: {
    Tables: {
      // Read-only projection. Mutations require the lease-checked RPCs.
      wa_reminders: {
        Row: { binding: string; send_at: string; confirmed_by: number | null; is_watch: boolean };
        Insert: never;
        Update: never;
        Relationships: [{
          foreignKeyName: "wa_reminders_confirmed_by_fkey";
          columns: ["confirmed_by"];
          isOneToOne: true;
          referencedRelation: "wa_jobs";
          referencedColumns: ["id"];
        }];
      };
      wa_introduced: {Row:{binding:string};Insert:never;Update:never;Relationships:[]};
      wa_personal_sources: {
        Row: { binding: string; source: string; revision: string; sealed: string | null;
          challenge: string | null; expires_at: string | null };
        Insert: never;
        Update: { sealed: string };
        Relationships: [];
      };
      wa_partner_outbox: {
        Row: {
          ticket: string; origin: string; destination: string | null; recipient_digest: string | null;
          state: "waiting" | "sending" | "accepted" | "delivered" | "failed" | "unknown";
          template: boolean; sent_digest: string | null; created_at: string; due: string; report: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["wa_partner_outbox"]["Row"]>;
        Insert: never;
        Relationships: [];
      };
      wa_jobs: {
        Row: {
          id: number; binding: string | null; phase: string; event_key: string;
          subject: string; file_origin: number | null; file_result: boolean; file_offer: string | null;
          file_ref: string | null; waiting_key: string | null; sent_digest: string | null; attempts: number;
          received_at: string; available_at: string; lease: string | null;
          calendar_cipher: string | null; agent_context: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      mcp_grants: {
        Row: {
          code_hash: string; challenge: string; client_id: string; redirect_uri: string;
          resource: string; actor_id: string; family_id: string; label: string;
          scopes: string[]; valid_until: string; binding: string | null; token_hash: string | null;
        };
        Insert: {
          code_hash: string; challenge: string; client_id: string; redirect_uri: string;
          resource: string; actor_id: string; family_id: string; label: string; scopes: string[];
        };
        Update: never;
        Relationships: [];
      };
      api_usage: {
        Row: {
          id: string; operation_id: string; operation: string; user_id: string | null;
          document_id: string | null; provider: string; provider_request_id: string | null;
          model: string | null; provider_units: number | null; input_tokens: number | null; cached_input_tokens: number | null;
          cache_write_tokens: number | null; output_tokens: number | null; cost_usd: number | null; occurred_at: string;
        };
        Insert: {
          id?: string; operation_id: string; operation: string; user_id?: string | null;
          document_id?: string | null; provider: string; provider_request_id?: string | null;
          model?: string | null; provider_units?: number | null; input_tokens?: number | null; cached_input_tokens?: number | null;
          cache_write_tokens?: number | null; output_tokens?: number | null; cost_usd?: number | null; occurred_at?: string;
        };
        Update: {
          provider_units?: number | null;
          cost_usd?: number | null;
        };
        Relationships: [];
      };
      billing_plans: {
        Row: {
          code: "free" | "founding" | "plus";
          display_name: string;
          is_paid: boolean;
          created_at: string;
        };
        Insert: {
          code: "free" | "founding" | "plus";
          display_name: string;
          is_paid: boolean;
          created_at?: string;
        };
        Update: {
          display_name?: string;
          is_paid?: boolean;
        };
        Relationships: [];
      };
      billing_metrics: {
        Row: { code: string; description: string; period: "month" };
        Insert: { code: string; description: string; period?: "month" };
        Update: { description?: string; period?: "month" };
        Relationships: [];
      };
      billing_plan_limits: {
        Row: {
          plan_code: "free" | "founding" | "plus";
          metric_code: string;
          monthly_limit: number | null;
          updated_at: string;
        };
        Insert: {
          plan_code: "free" | "founding" | "plus";
          metric_code: string;
          monthly_limit?: number | null;
          updated_at?: string;
        };
        Update: { monthly_limit?: number | null; updated_at?: string };
        Relationships: [];
      };
      billing_events: {
        Row: {
          id: string;
          provider: string;
          provider_event_id: string;
          event_type: string;
          family_id: string | null;
          payload_sha256: string | null;
          occurred_at: string | null;
          received_at: string;
          processed_at: string | null;
          processing_error: string | null;
        };
        Insert: {
          id?: string;
          provider: string;
          provider_event_id: string;
          event_type: string;
          family_id?: string | null;
          payload_sha256?: string | null;
          occurred_at?: string | null;
          received_at?: string;
          processed_at?: string | null;
          processing_error?: string | null;
        };
        Update: {
          family_id?: string | null;
          processed_at?: string | null;
          processing_error?: string | null;
        };
        Relationships: [];
      };
      family_entitlements: {
        Row: {
          family_id: string;
          plan_code: "free" | "founding" | "plus";
          status: "free" | "trialing" | "active" | "past_due" | "canceled" | "expired";
          trial_ends_at: string | null;
          current_period_ends_at: string | null;
          grace_ends_at: string | null;
          cancel_at_period_end: boolean;
          provider: string | null;
          provider_customer_id: string | null;
          provider_subscription_id: string | null;
          updated_at: string;
        };
        Insert: {
          family_id: string;
          plan_code?: "free" | "founding" | "plus";
          status?: "free" | "trialing" | "active" | "past_due" | "canceled" | "expired";
          trial_ends_at?: string | null;
          current_period_ends_at?: string | null;
          grace_ends_at?: string | null;
          cancel_at_period_end?: boolean;
          provider?: string | null;
          provider_customer_id?: string | null;
          provider_subscription_id?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["family_entitlements"]["Insert"]>;
        Relationships: [];
      };
      family_usage_periods: {
        Row: {
          family_id: string;
          metric_code: string;
          period_start: string;
          period_end: string;
          used: number;
          updated_at: string;
        };
        Insert: {
          family_id: string;
          metric_code: string;
          period_start: string;
          period_end: string;
          used?: number;
          updated_at?: string;
        };
        Update: { used?: number; updated_at?: string };
        Relationships: [];
      };
      family_usage_reservations: {
        Row: {
          id: string;
          family_id: string;
          metric_code: string;
          plan_code: "free" | "founding" | "plus";
          operation_key: string;
          amount: number;
          period_start: string;
          allowed: boolean;
          used_after: number | null;
          limit_at_reservation: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          metric_code: string;
          plan_code: "free" | "founding" | "plus";
          operation_key: string;
          amount: number;
          period_start: string;
          allowed?: boolean;
          used_after?: number | null;
          limit_at_reservation?: number | null;
          created_at?: string;
        };
        Update: {
          allowed?: boolean;
          used_after?: number | null;
          limit_at_reservation?: number | null;
        };
        Relationships: [];
      };
      notification_preferences: {
        Row: { user_id: string; family_id: string; category: "deadlines" | "handoffs" | "processing" | "family"; enabled: boolean };
        Insert: { user_id: string; family_id: string; category: "deadlines" | "handoffs" | "processing" | "family"; enabled?: boolean };
        Update: { enabled?: boolean };
        Relationships: [];
      };
      push_devices: {
        Row: { id: string; user_id: string; token: string; timezone: string; updated_at: string };
        Insert: { id: string; user_id: string; token: string; timezone?: string; updated_at?: string };
        Update: { user_id?: string; token?: string; timezone?: string; updated_at?: string };
        Relationships: [];
      };
      push_deliveries: {
        Row: PushDelivery;
        Insert: Pick<PushDelivery, "device_id" | "user_id" | "family_id" | "event_key" | "kind"> & Partial<PushDelivery>;
        Update: Partial<PushDelivery>;
        Relationships: [];
      };
      task_acceptances: {
        Row: { task_id: string; family_id: string; member_id: string; user_id: string; accepted_at: string };
        Insert: { task_id: string; family_id: string; member_id: string; user_id: string; accepted_at?: string };
        Update: { accepted_at?: string };
        Relationships: [];
      };
      user_consents: {
        Row: { user_id: string; ai_data_sharing: "granted" | "declined"; ai_data_sharing_at: string };
        Insert: { user_id: string; ai_data_sharing: "granted" | "declined"; ai_data_sharing_at?: string };
        Update: { ai_data_sharing?: "granted" | "declined"; ai_data_sharing_at?: string };
        Relationships: [];
      };

      // families -----------------------------------------------------------
      families: {
        Row: {
          id: string;
          name: string;
          created_by: string;
          created_at: string;
          /**
           * Durable marker set when the user completes the onboarding flow.
           * NULL means onboarding has not been completed yet (mid-onboarding
           * or no family). Once set, the user can access /familie and other
           * app routes even with zero family members (VAL-ONBOARD-026,
           * VAL-FAMILY-004). See migration 0011.
           */
          onboarding_completed_at: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          created_by: string;
          created_at?: string;
          onboarding_completed_at?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          created_by?: string;
          created_at?: string;
          onboarding_completed_at?: string | null;
        };
        Relationships: [];
      };
      family_memory: {
        Row: {
          family_id: string;
          revision: string;
          context_revision: string;
          sealed: string | null;
          updated_at: string;
        };
        Insert: {
          family_id: string;
          revision?: string;
          context_revision?: string;
          sealed?: string | null;
          updated_at?: string;
        };
        Update: {
          family_id?: string;
          revision?: string;
          context_revision?: string;
          sealed?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      wa_proactive_schedules: {
        Row: {
          binding: string;
          sealed_recipient: string | null;
          morning_enabled: boolean;
          morning_time: string;
          weekly_enabled: boolean;
          weekly_day: number;
          weekly_time: string;
          nudges_enabled: boolean;
          quiet_start: string;
          quiet_end: string;
          timezone: string;
          last_inbound_at: string | null;
          last_morning_day: string | null;
          last_weekly_day: string | null;
          last_nudge_day: string | null;
          updated_at: string;
        };
        Insert: {
          binding: string;
          sealed_recipient?: string | null;
          morning_enabled?: boolean;
          morning_time?: string;
          weekly_enabled?: boolean;
          weekly_day?: number;
          weekly_time?: string;
          nudges_enabled?: boolean;
          quiet_start?: string;
          quiet_end?: string;
          timezone?: string;
          last_inbound_at?: string | null;
          last_morning_day?: string | null;
          last_weekly_day?: string | null;
          last_nudge_day?: string | null;
          updated_at?: string;
        };
        Update: {
          binding?: string;
          sealed_recipient?: string | null;
          morning_enabled?: boolean;
          morning_time?: string;
          weekly_enabled?: boolean;
          weekly_day?: number;
          weekly_time?: string;
          nudges_enabled?: boolean;
          quiet_start?: string;
          quiet_end?: string;
          timezone?: string;
          last_inbound_at?: string | null;
          last_morning_day?: string | null;
          last_weekly_day?: string | null;
          last_nudge_day?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      family_invite_notifications: {
        Row: {
          id: string;
          recipient_user_id: string;
          actor_user_id: string;
          family_id: string;
          family_name: string;
          source_family_name: string | null;
          created_at: string;
          email_claimed_at: string | null;
          email_sent_at: string | null;
        };
        Insert: {
          id?: string;
          recipient_user_id: string;
          actor_user_id: string;
          family_id: string;
          family_name: string;
          source_family_name?: string | null;
          created_at?: string;
          email_claimed_at?: string | null;
          email_sent_at?: string | null;
        };
        Update: {
          id?: string;
          recipient_user_id?: string;
          actor_user_id?: string;
          family_id?: string;
          family_name?: string;
          source_family_name?: string | null;
          created_at?: string;
          email_claimed_at?: string | null;
          email_sent_at?: string | null;
        };
        Relationships: [];
      };
      family_email_aliases: {
        Row: {
          family_id: string;
          local_part: string;
          created_at: string;
        };
        Insert: {
          family_id: string;
          local_part: string;
          created_at?: string;
        };
        Update: {
          family_id?: string;
          local_part?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      signup_notifications: {
        Row: {
          user_id: string;
          email: string;
          created_at: string;
          email_claimed_at: string | null;
          email_sent_at: string | null;
        };
        Insert: {
          user_id: string;
          email: string;
          created_at?: string;
          email_claimed_at?: string | null;
          email_sent_at?: string | null;
        };
        Update: {
          user_id?: string;
          email?: string;
          created_at?: string;
          email_claimed_at?: string | null;
          email_sent_at?: string | null;
        };
        Relationships: [];
      };
      inbound_email_notifications: {
        Row: {
          id: string;
          family_id: string;
          recipient_email: string;
          kind: "received" | "failed";
          source_email_id: string;
          document_id: string | null;
          document_count: number;
          created_at: string;
          email_claimed_at: string | null;
          email_sent_at: string | null;
        };
        Insert: {
          id?: string;
          family_id: string;
          recipient_email: string;
          kind: "received" | "failed";
          source_email_id: string;
          document_id?: string | null;
          document_count?: number;
          created_at?: string;
          email_claimed_at?: string | null;
          email_sent_at?: string | null;
        };
        Update: {
          id?: string;
          family_id?: string;
          recipient_email?: string;
          kind?: "received" | "failed";
          source_email_id?: string;
          document_id?: string | null;
          document_count?: number;
          created_at?: string;
          email_claimed_at?: string | null;
          email_sent_at?: string | null;
        };
        Relationships: [];
      };
      signup_attributions: {
        Row: { user_id: string; attribution: unknown; created_at: string; updated_at: string };
        Insert: { user_id: string; attribution: unknown; created_at?: string; updated_at?: string };
        Update: { user_id?: string; attribution?: unknown; created_at?: string; updated_at?: string };
        Relationships: [];
      };
      inbound_emails: {
        Row: {
          id: string;
          family_id: string;
          source_email_id: string;
          from_address: string;
          subject: string;
          body_text: string | null;
          received_at: string;
          retention: "pending" | "kept" | "deleted";
          retention_decided_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          source_email_id: string;
          from_address?: string;
          subject?: string;
          body_text?: string | null;
          received_at?: string;
          retention?: "pending" | "kept" | "deleted";
          retention_decided_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          source_email_id?: string;
          from_address?: string;
          subject?: string;
          body_text?: string | null;
          received_at?: string;
          retention?: "pending" | "kept" | "deleted";
          retention_decided_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      inbound_suggestions: {
        Row: {
          id: string;
          family_id: string;
          inbound_email_id: string;
          kind: "calendar_event" | "task";
          title: string;
          starts_on: string | null;
          starts_time: string | null;
          ends_time: string | null;
          location: string | null;
          note: string | null;
          confidence: number;
          status: "pending" | "accepted" | "dismissed";
          created_calendar_event_id: string | null;
          created_task_id: string | null;
          decided_at: string | null;
          decided_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          inbound_email_id: string;
          kind: "calendar_event" | "task";
          title: string;
          starts_on?: string | null;
          starts_time?: string | null;
          ends_time?: string | null;
          location?: string | null;
          note?: string | null;
          confidence?: number;
          status?: "pending" | "accepted" | "dismissed";
          created_calendar_event_id?: string | null;
          created_task_id?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          inbound_email_id?: string;
          kind?: "calendar_event" | "task";
          title?: string;
          starts_on?: string | null;
          starts_time?: string | null;
          ends_time?: string | null;
          location?: string | null;
          note?: string | null;
          confidence?: number;
          status?: "pending" | "accepted" | "dismissed";
          created_calendar_event_id?: string | null;
          created_task_id?: string | null;
          decided_at?: string | null;
          decided_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      family_merge_document_paths: {
        Row: {
          document_id: string;
          family_id: string;
          file_url: string;
          created_at: string;
        };
        Insert: {
          document_id: string;
          family_id: string;
          file_url: string;
          created_at?: string;
        };
        Update: {
          document_id?: string;
          family_id?: string;
          file_url?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // product_events -----------------------------------------------------
      product_events: {
        Row: {
          id: string;
          user_id: string;
          family_id: string | null;
          event_name: string;
          properties: Record<string, string | number | boolean | null>;
          occurred_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          family_id?: string | null;
          event_name: string;
          properties?: Record<string, string | number | boolean | null>;
          occurred_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          family_id?: string | null;
          event_name?: string;
          properties?: Record<string, string | number | boolean | null>;
          occurred_at?: string;
        };
        Relationships: [];
      };
      // admin_access_attempts ---------------------------------------------
      admin_access_attempts: {
        Row: {
          id: string;
          user_id: string;
          attempted_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          attempted_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          attempted_at?: string;
        };
        Relationships: [];
      };
      // chat_action_executions ---------------------------------------------
      chat_action_executions: {
        Row: {
          id: string;
          family_id: string;
          action_id: string;
          tool_name: string;
          status: string;
          executed_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          action_id: string;
          tool_name: string;
          status?: string;
          executed_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          action_id?: string;
          tool_name?: string;
          status?: string;
          executed_at?: string;
        };
        Relationships: [];
      };
      // family_members -----------------------------------------------------
      family_members: {
        Row: {
          id: string;
          family_id: string;
          name: string;
          role: string | null;
          birthdate: string | null;
          avatar_color: string | null;
          created_at: string;
          /** Links a family member to an auth user (speaker identity). See migration 0014. */
          linked_user_id: string | null;
          /** Storage path of the member's uploaded profile photo. See migration 0022. */
          photo_url: string | null;
          /** @deprecated Superseded by family_member_relations (0064). */
          related_member_ids: string[];
          /** @deprecated Superseded by family_member_relations (0064). */
          relationship_label: string | null;
          /** When 0064 copied the deprecated columns over. Guards replays. */
          relations_backfilled_at: string | null;
        };
        Insert: {
          id?: string;
          family_id: string;
          name: string;
          role?: string | null;
          birthdate?: string | null;
          avatar_color?: string | null;
          created_at?: string;
          linked_user_id?: string | null;
          photo_url?: string | null;
          related_member_ids?: string[];
          relationship_label?: string | null;
          relations_backfilled_at?: string | null;
        };
        Update: {
          id?: string;
          family_id?: string;
          name?: string;
          role?: string | null;
          birthdate?: string | null;
          avatar_color?: string | null;
          created_at?: string;
          linked_user_id?: string | null;
          photo_url?: string | null;
          related_member_ids?: string[];
          relationship_label?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "family_members_family_id_fkey";
            columns: ["family_id"];
            isOneToOne: false;
            referencedRelation: "families";
            referencedColumns: ["id"];
          },
        ];
      };
      // family_member_relations ----------------------------------------------
      /**
       * One row per "<member> ist <role> von <related member>". See
       * migration 0064. A null related_member_id is a role without a
       * counterpart ("Mutter", with nobody else in the family yet).
       */
      family_member_relations: {
        Row: {
          id: string;
          family_id: string;
          member_id: string;
          related_member_id: string | null;
          role: string;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          member_id: string;
          related_member_id?: string | null;
          role: string;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          member_id?: string;
          related_member_id?: string | null;
          role?: string;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "family_member_relations_family_id_fkey";
            columns: ["family_id"];
            isOneToOne: false;
            referencedRelation: "families";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "family_member_relations_member_id_fkey";
            columns: ["member_id"];
            isOneToOne: false;
            referencedRelation: "family_members";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "family_member_relations_related_member_id_fkey";
            columns: ["related_member_id"];
            isOneToOne: false;
            referencedRelation: "family_members";
            referencedColumns: ["id"];
          },
        ];
      };
      // family_memberships ---------------------------------------------------
      family_memberships: {
        Row: {
          id: string;
          family_id: string;
          user_id: string;
          role: string; // 'owner' | 'adult' | 'viewer'
          created_at: string;
          // NULL = the welcome intro has not been acknowledged yet. Only
          // ever set for invited members (see 0056).
          intro_seen_at: string | null;
        };
        Insert: {
          id?: string;
          family_id: string;
          user_id: string;
          role?: string;
          created_at?: string;
          intro_seen_at?: string | null;
        };
        Update: {
          id?: string;
          family_id?: string;
          user_id?: string;
          role?: string;
          created_at?: string;
          intro_seen_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "family_memberships_family_id_fkey";
            columns: ["family_id"];
            isOneToOne: false;
            referencedRelation: "families";
            referencedColumns: ["id"];
          },
        ];
      };
      // family_invites -------------------------------------------------------
      family_invites: {
        Row: {
          id: string;
          family_id: string;
          token: string;
          role: string; // 'adult' | 'viewer'
          created_by: string | null;
          expires_at: string;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          token?: string;
          role?: string;
          created_by?: string | null;
          expires_at?: string;
          revoked_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          token?: string;
          role?: string;
          created_by?: string | null;
          expires_at?: string;
          revoked_at?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "family_invites_family_id_fkey";
            columns: ["family_id"];
            isOneToOne: false;
            referencedRelation: "families";
            referencedColumns: ["id"];
          },
        ];
      };
      // family_inventory_items ----------------------------------------------
      family_inventory_items: {
        Row: {
          id: string;
          family_id: string;
          name: string;
          item_type: string;
          metadata: Record<string, unknown>;
          tags: string[];
          linked_member_id: string | null;
          status: string;
          source_document_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          name: string;
          item_type: string;
          metadata?: Record<string, unknown>;
          tags?: string[];
          linked_member_id?: string | null;
          status?: string;
          source_document_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          name?: string;
          item_type?: string;
          metadata?: Record<string, unknown>;
          tags?: string[];
          linked_member_id?: string | null;
          status?: string;
          source_document_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "family_inventory_items_family_id_fkey";
            columns: ["family_id"];
            isOneToOne: false;
            referencedRelation: "families";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "family_inventory_items_linked_member_id_fkey";
            columns: ["linked_member_id"];
            isOneToOne: false;
            referencedRelation: "family_members";
            referencedColumns: ["id"];
          },
        ];
      };
      // collections ----------------------------------------------------------
      collections: {
        Row: {
          id: string;
          family_id: string;
          name: string;
          icon: string;
          color: string;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          name: string;
          icon?: string;
          color?: string;
          sort_order?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          name?: string;
          icon?: string;
          color?: string;
          sort_order?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "collections_family_id_fkey";
            columns: ["family_id"];
            isOneToOne: false;
            referencedRelation: "families";
            referencedColumns: ["id"];
          },
        ];
      };
      // documents ----------------------------------------------------------
      documents: {
        Row: {
          id: string;
          family_id: string;
          uploaded_by: string | null;
          title: string | null;
          document_type: string | null;
          category: string | null;
          status: string;
          file_url: string | null;
          original_filename: string | null;
          mime_type: string | null;
          page_count: number | null;
          corrections_text?: string | null;
          ocr_text: string | null;
          summary: string | null;
          error_message: string | null;
          failure_stage: string | null;
          failure_code: string | null;
          failed_at: string | null;
          created_at: string;
          confirmed_at: string | null;
          tags: string[];
          source: string;
          /** Pipeline version that produced the current extraction (see 0026). */
          extraction_version: number | null;
          /** Best-effort in-progress extraction preview while status = analyzing (see 0043). */
          partial_analysis: Record<string, unknown> | null;
          /** AES-256-GCM envelope (ciphertext only) for a hidden value; plaintext never stored. */
          secret: string | null;
          upload_key: string | null;
          source_email_id: string | null;
          source_attachment_id: string | null;
          source_email_recipient: string | null;
        };
        Insert: {
          id?: string;
          family_id: string;
          uploaded_by: string;
          title?: string | null;
          document_type?: string | null;
          category?: string | null;
          status?: string;
          file_url?: string | null;
          original_filename?: string | null;
          mime_type?: string | null;
          page_count?: number | null;
          corrections_text?: string | null;
          ocr_text?: string | null;
          summary?: string | null;
          error_message?: string | null;
          failure_stage?: string | null;
          failure_code?: string | null;
          failed_at?: string | null;
          created_at?: string;
          confirmed_at?: string | null;
          tags?: string[];
          source?: string;
          extraction_version?: number | null;
          partial_analysis?: Record<string, unknown> | null;
          secret?: string | null;
          upload_key?: string | null;
          source_email_id?: string | null;
          source_attachment_id?: string | null;
          source_email_recipient?: string | null;
        };
        Update: {
          id?: string;
          family_id?: string;
          uploaded_by?: string | null;
          title?: string | null;
          document_type?: string | null;
          category?: string | null;
          status?: string;
          file_url?: string | null;
          original_filename?: string | null;
          mime_type?: string | null;
          page_count?: number | null;
          corrections_text?: string | null;
          ocr_text?: string | null;
          summary?: string | null;
          error_message?: string | null;
          failure_stage?: string | null;
          failure_code?: string | null;
          failed_at?: string | null;
          created_at?: string;
          confirmed_at?: string | null;
          tags?: string[];
          source?: string;
          extraction_version?: number | null;
          partial_analysis?: Record<string, unknown> | null;
          secret?: string | null;
          upload_key?: string | null;
          source_email_id?: string | null;
          source_attachment_id?: string | null;
          source_email_recipient?: string | null;
        };
        Relationships: [];
      };
      // contacts -----------------------------------------------------------
      contacts: {
        Row: {
          id: string;
          family_id: string;
          source_document_id: string | null;
          source_key: string | null;
          name: string;
          organization: string | null;
          role: string | null;
          phone: string | null;
          email: string | null;
          status: "suggested" | "confirmed" | "dismissed";
          user_edited_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          source_document_id?: string | null;
          source_key?: string | null;
          name: string;
          organization?: string | null;
          role?: string | null;
          phone?: string | null;
          email?: string | null;
          status?: "suggested" | "confirmed" | "dismissed";
          user_edited_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          source_key?: string | null;
          name?: string;
          organization?: string | null;
          role?: string | null;
          phone?: string | null;
          email?: string | null;
          status?: "suggested" | "confirmed" | "dismissed";
          user_edited_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      // document_pages -----------------------------------------------------
      document_pages: {
        Row: {
          id: string;
          document_id: string;
          page_number: number;
          image_url: string | null;
          ocr_markdown: string | null;
          layout_json: Record<string, unknown> | null;
        };
        Insert: {
          id?: string;
          document_id: string;
          page_number: number;
          image_url?: string | null;
          ocr_markdown?: string | null;
          layout_json?: Record<string, unknown> | null;
        };
        Update: {
          id?: string;
          document_id?: string;
          page_number?: number;
          image_url?: string | null;
          ocr_markdown?: string | null;
          layout_json?: Record<string, unknown> | null;
        };
        Relationships: [];
      };
      // extracted_entities -------------------------------------------------
      extracted_entities: {
        Row: {
          id: string;
          document_id: string;
          family_id: string;
          entity_type: string;
          entity_value: string;
          normalized_value: string | null;
          label: string | null;
          amount_minor: number | null;
          currency: string | null;
          amount_kind: string | null;
          value_date: string | null;
          confidence: number;
          confirmed: boolean;
          linked_object_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          document_id: string;
          family_id: string;
          entity_type: string;
          entity_value: string;
          normalized_value?: string | null;
          label?: string | null;
          amount_minor?: number | null;
          currency?: string | null;
          amount_kind?: string | null;
          value_date?: string | null;
          confidence?: number;
          confirmed?: boolean;
          linked_object_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          document_id?: string;
          family_id?: string;
          entity_type?: string;
          entity_value?: string;
          normalized_value?: string | null;
          label?: string | null;
          amount_minor?: number | null;
          currency?: string | null;
          amount_kind?: string | null;
          value_date?: string | null;
          confidence?: number;
          confirmed?: boolean;
          linked_object_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      // tasks --------------------------------------------------------------
      tasks: {
        Row: {
          action_version: number;
          id: string;
          family_id: string;
          document_id: string | null;
          title: string;
          description: string | null;
          due_date: string | null;
          status: string;
          confidence: number;
          confirmed: boolean;
          created_at: string;
          tags: string[];
          assigned_to: string | null;
          completed_at: string | null;
          recurrence: string;
          recurrence_until: string | null;
          recurrence_parent_id: string | null;
        };
        Insert: {
          id?: string;
          family_id: string;
          document_id?: string | null;
          title: string;
          description?: string | null;
          due_date?: string | null;
          status?: string;
          confidence?: number;
          confirmed?: boolean;
          created_at?: string;
          tags?: string[];
          assigned_to?: string | null;
          completed_at?: string | null;
          recurrence?: string;
          recurrence_until?: string | null;
          recurrence_parent_id?: string | null;
        };
        Update: {
          id?: string;
          family_id?: string;
          document_id?: string | null;
          title?: string;
          description?: string | null;
          due_date?: string | null;
          status?: string;
          confidence?: number;
          confirmed?: boolean;
          created_at?: string;
          tags?: string[];
          assigned_to?: string | null;
          completed_at?: string | null;
          recurrence?: string;
          recurrence_until?: string | null;
          recurrence_parent_id?: string | null;
        };
        Relationships: [];
      };
      // calendar_events ----------------------------------------------------
      calendar_events: {
        Row: {
          id: string;
          family_id: string;
          title: string;
          note: string | null;
          starts_on: string;
          ends_on: string;
          all_day: boolean;
          starts_time: string | null;
          ends_time: string | null;
          recurrence: string;
          recurrence_until: string | null;
          recurrence_exceptions: string[];
          location: string | null;
          responsible_member_id: string | null;
          document_id: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          title: string;
          note?: string | null;
          starts_on: string;
          ends_on?: string;
          all_day?: boolean;
          starts_time?: string | null;
          ends_time?: string | null;
          recurrence?: string;
          recurrence_until?: string | null;
          recurrence_exceptions?: string[];
          location?: string | null;
          responsible_member_id?: string | null;
          document_id?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          title?: string;
          note?: string | null;
          starts_on?: string;
          ends_on?: string;
          all_day?: boolean;
          starts_time?: string | null;
          ends_time?: string | null;
          recurrence?: string;
          recurrence_until?: string | null;
          recurrence_exceptions?: string[];
          location?: string | null;
          responsible_member_id?: string | null;
          document_id?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      // calendar_event_seen --------------------------------------------------
      calendar_event_seen: {
        Row: {
          event_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          event_id: string;
          user_id: string;
          created_at?: string;
        };
        Update: {
          event_id?: string;
          user_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // calendar_suggestion_dismissals -------------------------------------
      calendar_suggestion_dismissals: {
        Row: {
          family_id: string;
          entity_id: string;
          created_at: string;
        };
        Insert: {
          family_id: string;
          entity_id: string;
          created_at?: string;
        };
        Update: {
          family_id?: string;
          entity_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // calendar_feed_tokens -------------------------------------------------
      calendar_feed_tokens: {
        Row: {
          family_id: string;
          token: string;
          created_at: string;
        };
        Insert: {
          family_id: string;
          token?: string;
          created_at?: string;
        };
        Update: {
          family_id?: string;
          token?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // calendar_event_attendees -----------------------------------------
      calendar_event_attendees: {
        Row: {
          event_id: string;
          family_member_id: string;
          created_at: string;
        };
        Insert: {
          event_id: string;
          family_member_id: string;
          created_at?: string;
        };
        Update: {
          event_id?: string;
          family_member_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // task_documents ----------------------------------------------
      task_documents: {
        Row: {
          id: string;
          task_id: string;
          document_id: string;
          family_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          task_id: string;
          document_id: string;
          family_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          task_id?: string;
          document_id?: string;
          family_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      // knowledge_nodes ----------------------------------------------------
      knowledge_nodes: {
        Row: {
          id: string;
          family_id: string;
          type: string;
          label: string;
          properties_json: Record<string, unknown>;
          /** pgvector(1536) as its text form, null until embedded. */
          label_embedding: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          type: string;
          label: string;
          properties_json?: Record<string, unknown>;
          label_embedding?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          type?: string;
          label?: string;
          properties_json?: Record<string, unknown>;
          label_embedding?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      // knowledge_edges ----------------------------------------------------
      knowledge_edges: {
        Row: {
          id: string;
          family_id: string;
          source_node_id: string;
          target_node_id: string;
          relation_type: string;
          confidence: number;
          source_document_id: string | null;
          confirmed: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          source_node_id: string;
          target_node_id: string;
          relation_type: string;
          confidence?: number;
          source_document_id?: string | null;
          confirmed?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          source_node_id?: string;
          target_node_id?: string;
          relation_type?: string;
          confidence?: number;
          source_document_id?: string | null;
          confirmed?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      // document_embeddings ------------------------------------------------
      document_embeddings: {
        Row: {
          id: string;
          document_id: string;
          family_id: string;
          chunk_text: string;
          embedding: string | null; // vector(1536) — represented as string in JS
          metadata_json: Record<string, unknown>;
          /** Pipeline version that produced this embedding (see 0026). */
          pipeline_version: number;
        };
        Insert: {
          id?: string;
          document_id: string;
          family_id: string;
          chunk_text: string;
          embedding?: string | null;
          metadata_json?: Record<string, unknown>;
          pipeline_version?: number;
        };
        Update: {
          id?: string;
          document_id?: string;
          family_id?: string;
          chunk_text?: string;
          embedding?: string | null;
          metadata_json?: Record<string, unknown>;
          pipeline_version?: number;
        };
        Relationships: [];
      };
      // document_facts -------------------------------------------------------
      document_facts: {
        Row: {
          id: string;
          document_id: string;
          family_id: string;
          fact_type: string;
          label: string;
          value: string;
          normalized_value: string;
          confidence: number;
          confirmed: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          document_id: string;
          family_id: string;
          fact_type: string;
          label: string;
          value: string;
          normalized_value: string;
          confidence?: number;
          confirmed?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          document_id?: string;
          family_id?: string;
          fact_type?: string;
          label?: string;
          value?: string;
          normalized_value?: string;
          confidence?: number;
          confirmed?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      // processing_jobs ------------------------------------------------------
      processing_jobs: {
        Row: {
          id: string;
          family_id: string;
          document_id: string | null;
          job_type: string; // 'ocr' | 'analyze' | 'reindex'
          status: string; // 'pending' | 'running' | 'done' | 'failed' | 'dead'
          attempts: number;
          max_attempts: number;
          run_after: string;
          payload: Record<string, unknown>;
          last_error: string | null;
          created_at: string;
          updated_at: string;
          started_at: string | null;
          finished_at: string | null;
        };
        Insert: {
          id?: string;
          family_id: string;
          document_id?: string | null;
          job_type: string;
          status?: string;
          attempts?: number;
          max_attempts?: number;
          run_after?: string;
          payload?: Record<string, unknown>;
          last_error?: string | null;
          created_at?: string;
          updated_at?: string;
          started_at?: string | null;
          finished_at?: string | null;
        };
        Update: {
          id?: string;
          family_id?: string;
          document_id?: string | null;
          job_type?: string;
          status?: string;
          attempts?: number;
          max_attempts?: number;
          run_after?: string;
          payload?: Record<string, unknown>;
          last_error?: string | null;
          created_at?: string;
          updated_at?: string;
          started_at?: string | null;
          finished_at?: string | null;
        };
        Relationships: [];
      };
      // chat_conversations -------------------------------------------------
      chat_conversations: {
        Row: {
          id: string;
          family_id: string;
          title: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          title?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          title?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      // chat_messages ------------------------------------------------------
      chat_messages: {
        Row: {
          id: string;
          conversation_id: string;
          family_id: string;
          role: string;
          content: string;
          sources: Record<string, unknown>[] | null;
          card: Record<string, unknown> | null;
          actions: Record<string, unknown>[] | null;
          response_state: string;
          suggestion: Record<string, unknown> | null;
          feedback: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          conversation_id: string;
          family_id: string;
          role: string;
          content: string;
          sources?: Record<string, unknown>[] | null;
          card?: Record<string, unknown> | null;
          actions?: Record<string, unknown>[] | null;
          response_state?: string;
          suggestion?: Record<string, unknown> | null;
          feedback?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          conversation_id?: string;
          family_id?: string;
          role?: string;
          content?: string;
          sources?: Record<string, unknown>[] | null;
          card?: Record<string, unknown> | null;
          actions?: Record<string, unknown>[] | null;
          response_state?: string;
          suggestion?: Record<string, unknown> | null;
          feedback?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      // chat_feedback_events -------------------------------------------------
      chat_feedback_events: {
        Row: {
          id: string;
          family_id: string;
          message_id: string | null;
          rating: string;
          reasons: string[];
          comment: string | null;
          query_kind: string;
          sources_count: number;
          answer_length: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          family_id: string;
          message_id?: string | null;
          rating: string;
          reasons?: string[];
          comment?: string | null;
          query_kind?: string;
          sources_count?: number;
          answer_length?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          family_id?: string;
          message_id?: string | null;
          rating?: string;
          reasons?: string[];
          comment?: string | null;
          query_kind?: string;
          sources_count?: number;
          answer_length?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      // chat_usage ---------------------------------------------------------
      chat_usage: {
        Row: {
          id: string;
          family_id: string;
          usage_date: string;
          message_count: number;
          token_count: number;
        };
        Insert: {
          id?: string;
          family_id: string;
          usage_date?: string;
          message_count?: number;
          token_count?: number;
        };
        Update: {
          id?: string;
          family_id?: string;
          usage_date?: string;
          message_count?: number;
          token_count?: number;
        };
        Relationships: [];
      };
      // voice_transcription_usage ----------------------------------------
      voice_transcription_usage: {
        Row: {
          id: string;
          family_id: string;
          usage_date: string;
          transcription_count: number;
        };
        Insert: {
          id?: string;
          family_id: string;
          usage_date?: string;
          transcription_count?: number;
        };
        Update: {
          id?: string;
          family_id?: string;
          usage_date?: string;
          transcription_count?: number;
        };
        Relationships: [];
      };
    };
    Views: {
      wa_proactive_current: {
        Row: Database["public"]["Tables"]["wa_proactive_schedules"]["Row"] & {
          actor_id: string; family_id: string; subject_digest: string; grants: string[];
          family_sealed: string | null; personal_sealed: string | null;
          morning_due: boolean; weekly_due: boolean; nudge_due: boolean; local_day: string;
        };
        Relationships: [];
      };
    };
    Functions: {
      wa_fragments: {
        Args: { p_job: number; p_claim: string; p_original: string; p_keys?: string[]; p_joined?: string };
        Returns: { event: string; payload: string }[] | boolean | null;
      };
      wa_split: { Args: { job: number; claim: string; parts: { key: string; payload: string }[] }; Returns: boolean };
      wa_undo_update: { Args: { job: number; claim: string; source_key: string; reply_to: string; prior: Record<string, unknown> }; Returns: Record<string, unknown> | null };
      wa_prepare: { Args: { job: number; claim: string; command: Record<string, unknown> }; Returns: Record<string, unknown> | null };
      wa_decide: { Args: { job: number; claim: string; source_key: string; reply_to: string; decision: string }; Returns: Record<string, unknown> | null };
      wa_revision_sources: { Args: { job: number; claim: string; reply_to?: string }; Returns: string[] };
      wa_expired_uploads: { Args: Record<string, never>; Returns: string[] };
      wa_removed_uploads: { Args: { paths: string[] }; Returns: undefined };
      wa_holiday: { Args: { job: number; claim: string; operation: string; offer?: Record<string, unknown>; source_key?: string; reply_to?: string }; Returns: Record<string, unknown> | null };
      wa_apple_snapshot: {
        Args: { p_actor: string; p_binding: string; p_operation: "start" | "refresh" | "stop" | "check"; p_device?: string; p_sealed?: string };
        Returns: boolean;
      };
      wa_monitor: {
        Args: { p_actor: string; p_binding: string; p_op: "read" | "start" | "stop" | "poll" | "checkpoint" | "valid";
          p_sealed?: string; p_version?: string; p_job?: number; p_claim?: string };
        Returns: { sealed?: string; revision?: string; expires?: string } | null;
      };
      wa_read_activity: {
        Args: { job: number; claim: string; erase: boolean };
        Returns: { items: { kind: string; stamp: string }[] } | null;
      };
      wa_source_edit: {
        Args: { p_actor: string; p_binding: string; p_operation: "begin" | "finish" | "list" | "disconnect";
          p_source?: string; p_challenge?: string; p_sealed?: string };
        Returns: { linked: string[] } | null;
      };
      wa_file_context: { Args: { job: number; claim: string; reply_to?: string }; Returns: { source: string; offer: string | null; document: string | null } | null };
      wa_series: { Args: { job: number; claim: string; content: string; items: { due: string; key: string; body: string }[] }; Returns: boolean };
      wa_remind: { Args: { job: number; claim: string; operation: string; content: string; due_at?: string; next_event?: string; body?: string; original?: string; reply_to?: string }; Returns: boolean };
      wa_watch: { Args: { job: number; claim: string; operation: string; content: string; due_at?: string; next_event?: string; body?: string; original?: string; reply_to?: string }; Returns: boolean };
      wa_reminder_active: { Args: { job: number; claim: string }; Returns: boolean };
      wa_reminder_deadline: { Args: { job: number; claim: string }; Returns: string | null };
      wa_release_reminders: { Args: Record<string, never>; Returns: undefined };
      wa_wait_for_file: { Args: { job: number; claim: string; doc: string; next_key: string; sealed: string; acknowledgement: string }; Returns: boolean };
      wa_release_files: { Args: Record<string, never>; Returns: undefined };
      wa_file_status_allowed: { Args: { job: number; claim: string; doc: string }; Returns: boolean };
      manage_week_pass: {
        Args: { p_family: string; p_actor: string; p_action: "issue"|"revoke"|"status";
          p_hash?: string; p_day?: string; p_job?: number; p_claim?: string };
        Returns: {active:boolean;expires?:string|null}|null;
      };
      week_pass_state: {
        Args: {p_hash:string;p_operation?:string;p_sealed?:string;p_expected?:string;p_legacy?:string};
        Returns: { family:string;through:string;expires:string;revision?:string|null;sealed?:string|null;
          duplicate?:boolean;legacy?:string|null;legacy_revision?:string|null;conflict?:boolean }|null;
      };
      family_week: {
        Args: { p_family: string; p_actor: string; p_operation?: string; p_expected?: string;
          p_sealed?: string; p_job?: number; p_claim?: string; p_legacy?: string };
        Returns: { revision?: string | null; sealed?: string | null; duplicate?: boolean;
          legacy?: string | null; legacy_revision?: string | null; conflict?: boolean } | null;
      };
      wa_corrected_body: { Args: { doc: string }; Returns: string | null };
      wa_archive_year: {
        Args: { job: number; claim: string; target_year: number; sent_only: boolean; allowed: string[] | null };
        Returns: string[];
      };
      wa_upload_year: { Args: { job: number; claim: string; target_year: number; sent_only: boolean }; Returns: string[] };
      wa_upload_matches: {
        Args: { job: number; claim: string; needle: string; query_vector: string | null; allowed: string[] | null; seen: string[] };
        Returns: { document_id: string | null; excerpt: string | null; score: number | null; page_no: number | null;
          pending: boolean; source_title: string | null; uploaded_at: string | null }[];
      };
      wa_document_matches: {
        Args: { job: number; claim: string; personal: boolean; needle: string; query_vector: string | null; allowed: string[] | null };
        Returns: { document_id: string | null; excerpt: string | null; score: number | null; page_no: number | null; pending: boolean }[];
      };
      wa_quoted_upload: { Args: { job: number; claim: string; inbound_key: string; receipt_key: string }; Returns: string | null };
      wa_open_upload: { Args: { job: number; claim: string; doc: string }; Returns: boolean };
      wa_file_access: { Args: { job: number; claim: string; doc: string }; Returns: boolean };
      wa_commit_upload: { Args: {
        job: number; claim: string; source_key: string; reply_to: string | null;
        doc: string; path: string; mime: string; metered: boolean; fingerprint: string;
        filename: string | null; failure_key: string | null; failure_body: string | null;
      }; Returns: string | null };
      wa_file_edit: { Args: { job: number; claim: string; kind: string; source_key: string | null; reply_to: string | null; sealed: string | null; doc: string | null; path: string | null; mime: string | null }; Returns: boolean };
      wa_stage_learning: { Args: { job:number; claim:string; expected_revision:string | null; cipher:string;voice:boolean; prior?:string; initial_memory?:string | null; expected_family?:string | null; initial_family_memory?:string | null }; Returns:boolean };
      wa_confirm_learning: { Args: {job:number; claim:string; original:string; reply_to:string}; Returns:boolean };
      wa_claim_learning: { Args: Record<string,never>; Returns: Record<string,unknown> | null };
      wa_check_learning: { Args: {job:number; claim:string; expected_revision:string; expected_family?:string | null}; Returns:boolean };
      wa_defer_learning: { Args: { job: number; claim: string }; Returns: boolean };
      wa_complete_learning: { Args: {job:number; claim:string; cipher:string|null; family_cipher?:string|null}; Returns:boolean };
      wa_memory_read: { Args: { job: number; claim: string }; Returns: { learning_pending?: boolean; revision: string | null; context_revision?: string | null; sealed: string | null; family_revision?: string | null; family_context_revision?: string | null; family_sealed?: string | null } | null };
      wa_accept_handoff: { Args: {
        job: number; claim: string; expected: string | null; sealed_value: string | null; content: string;
        expected_family: string | null; family_sealed: string; target: string; ticket_key: string;
        origin_binding: string; new_member: string; prior_member: string; appointment: Record<string, string | boolean | null>;
      }; Returns: boolean };
      wa_partner_save: { Args: {
        job: number; claim: string; expected: string | null; sealed_value: string | null; content: string;
        expected_family: string | null; family_sealed: string; target: string; ticket_key: string; asking: boolean;
      }; Returns: boolean };
      wa_partner_claim: { Args: { ticket_key: string; reporting: boolean; cipher: string; version_at: string; use_template: boolean; outcome?: string }; Returns: boolean };
      wa_partner_receipt: { Args: { ticket_key: string; recipient: string; sent: string; delivered: boolean }; Returns: boolean };
      wa_memory_save: { Args: { job: number; claim: string; expected: string | null; sealed_value: string | null; content: string; expected_family?: string | null; family_sealed?: string | null; update_family?: boolean }; Returns: boolean };
      wa_revise: { Args: { job: number; claim: string; source_key: string; patch: Record<string, unknown>; reply_to?: string }; Returns: Record<string, unknown> | null };
      wa_agent_context: { Args: { job: number; claim: string; reply_to?: string }; Returns: { source: string; sealed: string } | null };
      wa_welcome_outbox: { Args: { job: number; claim: string; content: string; sealed: string; actor: string; family: string }; Returns: boolean };
      wa_agent_outbox: { Args: { job: number; claim: string; content: string; sealed: string; actor: string; family: string }; Returns: boolean };
      wa_reserve: { Args: { job: number; claim: string; budget: number; reply_to?: string }; Returns: Record<string, unknown> | null };
      wa_clarify: { Args: { job: number; claim: string; sealed: string }; Returns: boolean };
      wa_request_link: { Args: { f: string; code_digest: string }; Returns: boolean };
      wa_enqueue: {
        Args: { event_id: string; sender: string; received: string; sealed: string; command: string; code_digest: string | null; masked: string };
        Returns: boolean;
      };
      wa_calendar: { Args: { job: number; claim: string; operation: string; source_key?: string; reply_to?: string; cipher?: string; command?: Record<string, string | null> }; Returns: string };
      wa_checkpoint_research: { Args: { job: number; claim: string; completed: number; sealed: string }; Returns: boolean };
      wa_research: { Args: { job: number; claim: string; operation: string; next_key?: string; sealed?: string; acknowledgement?: string }; Returns: string };
      wa_voice_latency: { Args: Record<never, never>; Returns: unknown };
      wa_health_metrics: { Args: Record<string, never>; Returns: Record<string, number | null> };
      wa_proactive_page: { Args: { p_after?: string }; Returns: Record<string, unknown>[] };
      wa_initiative_guard: {
        Args: { p_binding: string; p_version: string; p_day: string; p_kind: string; p_memory: string;
          p_phase: string; p_snapshot?: string; p_topic?: string };
        Returns: boolean;
      };
      wa_proactive_claim: { Args: { p_binding: string; p_kind: string; p_day: string; p_version: string }; Returns: boolean };
      wa_proactive_push_allowed: { Args: { p_actor: string; p_family: string; p_event: string }; Returns: boolean };
      wa_proactive_eligible: { Args: { p_limit?: number }; Returns: Record<string, unknown>[] };
      wa_voice_metrics: { Args: { job: number; claim: string; download_ms: number; transcription_ms: number }; Returns: undefined };
      wa_claim_job: { Args: Record<string, never>; Returns: Record<string, unknown> | null };
      wa_claim_reminder: { Args: Record<string, never>; Returns: Record<string, unknown> | null };
      wa_authority: { Args: { job: number; claim: string }; Returns: Record<string, unknown> | null };
      wa_finish: { Args: { job: number; claim: string; outcome: string; content?: string }; Returns: boolean };
      mcp_proposal_source: {
        Args: { proposal: string };
        Returns: Record<string, unknown> | null;
      };
      exchange_mcp_code: {
        Args: {
          code_digest: string; verifier_challenge: string; client_name: string; callback_uri: string;
          audience: string; access_digest: string; subject_digest: string;
        };
        Returns: string[] | null;
      };
      resolve_mcp_token: {
        Args: { access_digest: string; audience: string };
        Returns: Record<string, unknown> | null;
      };
      manage_channels: {
        Args: { family: string; operation?: string; connection_id?: string; scopes?: string[] };
        Returns: Record<string, unknown>;
      };
      stage_channel: {
        Args: { actor: string; family: string; provider: string; digest: string; display_name: string; scopes: string[] };
        Returns: string;
      };
      channel_tasks: {
        Args: { binding: string; provider: string; digest: string; operation: string; input: Record<string, unknown> };
        Returns: Record<string, unknown>;
      };
      submit_task_form: {
        Args: {
          request_key: string; family: string | null; target: string | null;
          kind: string; patch: Record<string, unknown>; labels: string[] | null; completed: string | null;
        };
        Returns: Record<string, unknown>;
      };
      task_proposal: {
        Args: {
          operation: "create" | "get" | "revise" | "confirm" | "reject";
          proposal?: string;
          family?: string;
          kind?: string;
          target?: string;
          patch?: Record<string, unknown>;
        };
        Returns: Record<string, unknown>;
      };
      record_app_open: {
        Args: { p_family_id?: string | null; p_platform?: string };
        /** The Berlin day (YYYY-MM-DD) whose open is recorded; null before setup. */
        Returns: string | null;
      };
      admin_app_opens_tracked_since: {
        Args: Record<string, never>;
        Returns: string | null;
      };
      admin_forwarding_family_count: {
        Args: Record<string, never>;
        Returns: number;
      };
      admin_growth_event_days: {
        Args: { p_since: string; p_event_names: string[] };
        /** One JSON array of per-user, per-event, per-Berlin-day rows. */
        Returns: unknown;
      };
      get_family_entitlement: {
        Args: { p_family_id: string; p_at?: string };
        Returns: {
          family_id: string;
          plan: "free" | "founding" | "plus";
          status: "free" | "trialing" | "active" | "past_due" | "canceled" | "expired";
          access_ends_at: string | null;
          limits: Record<string, number | null>;
        } | null;
      };
      get_family_entitlement_admin: {
        Args: { p_family_id: string; p_at?: string };
        Returns: {
          family_id: string;
          plan: "free" | "founding" | "plus";
          status: "free" | "trialing" | "active" | "past_due" | "canceled" | "expired";
          access_ends_at: string | null;
          limits: Record<string, number | null>;
        } | null;
      };
      resolve_family_entitlement: {
        Args: { p_family_id: string; p_at?: string };
        Returns: {
          effective_plan_code: "free" | "founding" | "plus";
          entitlement_status: string;
          access_ends_at: string | null;
        }[];
      };
      reserve_family_usage: {
        Args: {
          p_family_id: string;
          p_metric_code: string;
          p_amount: number;
          p_operation_key: string;
          p_at?: string;
        };
        Returns: {
          allowed: boolean;
          duplicate: boolean;
          plan: "free" | "founding" | "plus";
          metric: string;
          used: number;
          limit: number | null;
          period_start: string;
          period_end: string;
        };
      };
      release_family_usage: {
        Args: {
          p_family_id: string;
          p_metric_code: string;
          p_operation_key: string;
          p_at?: string;
        };
        Returns: boolean;
      };
      record_billing_event: {
        Args: {
          p_provider: string;
          p_provider_event_id: string;
          p_event_type: string;
          p_family_id?: string | null;
          p_payload_sha256?: string | null;
          p_occurred_at?: string | null;
        };
        Returns: boolean;
      };
      document_correction_evidence: { Args: { p_document_id: string }; Returns: string | null };
      document_correction_revision: { Args: { p_document_id: string }; Returns: string | null };
      correct_confirmed_document: {
        Args: { p_update: Database["public"]["Functions"]["update_confirmed_document"]["Args"]; p_corrections: NonNullable<import("@/lib/schemas/document-update").DocumentUpdatePayload["corrections"]> };
        Returns: UpdateDocumentRpcResult;
      };
      claim_push_deliveries: { Args: { p_limit?: number }; Returns: PushDelivery[] };
      accept_family_task: { Args: { p_task_id: string }; Returns: undefined };

      append_to_manual_note: {
        Args: {
          p_document_id: string;
          p_family_id: string;
          p_append_content: string;
        };
        Returns: {
          result_status: string;
          note_title: string | null;
        }[];
      };
      create_calendar_event_with_attendees: {
        Args: {
          p_family_id: string;
          p_title: string;
          p_note: string;
          p_date: string;
          p_all_day: boolean;
          p_starts_time: string | null;
          p_ends_time: string | null;
          p_location: string;
          p_attendee_ids?: string[];
        };
        Returns: Database["public"]["Tables"]["calendar_events"]["Row"];
      };
      update_calendar_event_with_attendees: {
        Args: {
          p_event_id: string;
          p_title: string;
          p_note: string;
          p_date: string;
          p_all_day: boolean;
          p_starts_time: string | null;
          p_ends_time: string | null;
          p_location: string;
          p_attendee_ids?: string[];
        };
        Returns: Database["public"]["Tables"]["calendar_events"]["Row"];
      };
      skip_calendar_event_occurrence: {
        Args: { p_event_id: string; p_date: string };
        Returns: Database["public"]["Tables"]["calendar_events"]["Row"];
      };
      restore_calendar_event_occurrence: {
        Args: { p_event_id: string; p_date: string };
        Returns: Database["public"]["Tables"]["calendar_events"]["Row"];
      };
      reserve_voice_transcription: {
        Args: { p_family_id: string; p_limit: number };
        Returns: {
          allowed: boolean;
          used: number;
          remaining: number;
        }[];
      };
      search_family_contacts: {
        Args: { p_family_id: string; p_query: string; p_limit?: number };
        Returns: {
          id: string;
          name: string;
          organization: string | null;
          role: string | null;
          phone: string | null;
          email: string | null;
        }[];
      };
      user_belongs_to_family: {
        Args: { fam_id: string };
        Returns: boolean;
      };
      // Inbound-email proposals. Writes go through these RPCs so a client can
      // only ever accept the exact proposal it was shown, never a rewritten
      // one. See supabase/migrations/0067_email_insights.sql.
      accept_inbound_suggestion: {
        Args: { p_suggestion_id: string };
        Returns: string | null;
      };
      dismiss_inbound_suggestion: {
        Args: { p_suggestion_id: string };
        Returns: undefined;
      };
      decide_inbound_email_retention: {
        Args: { p_inbound_email_id: string; p_keep: boolean };
        Returns: undefined;
      };
      // replace_member_relations — swaps one member's relationship rows in a
      // single transaction and returns the rows as they were before, for the
      // caller to diff. See supabase/migrations/0064_family_member_relations.sql.
      replace_member_relations: {
        Args: {
          p_member_id: string;
          p_relations: {
            related_member_id: string | null;
            role: string;
            sort_order: number;
          }[];
        };
        Returns: {
          member_id: string;
          related_member_id: string | null;
          role: string;
          sort_order: number;
        }[];
      };
      // mark_family_intro_seen — stamps family_memberships.intro_seen_at for
      // the caller. The only permitted write to a member's own row; see
      // supabase/migrations/0056_membership_welcome_intro.sql.
      mark_family_intro_seen: {
        Args: Record<string, never>;
        Returns: { status: string; updated?: number };
      };
      // confirm_document — single-transaction atomic confirm RPC.
      // See supabase/migrations/0005_confirm_rpc.sql.
      // The complex array params are passed as JSONB; the route serializes
      // them and the RPC iterates with jsonb_array_elements.
      confirm_document: {
        Args: {
          p_document_id: string;
          p_family_id: string;
          p_title: string;
          p_summary: string;
          p_document_type: string;
          p_category: string;
          p_persons: ConfirmRpcPerson[];
          p_organizations: ConfirmRpcOrganization[];
          p_embeddings: ConfirmRpcEmbedding[];
          p_label_embeddings: ConfirmRpcLabelEmbedding[];
          p_entities: ConfirmRpcEntity[];
          p_tasks: ConfirmRpcTask[];
          p_facts: ConfirmRpcFact[];
          p_events: ConfirmRpcEvent[];
          p_pipeline_version: number;
        };
        Returns: ConfirmRpcResult;
      };
      // update_confirmed_document — edit a document that is already in the
      // family book: rewrites its row, knowledge graph, embeddings, and
      // entities in one transaction, leaving status/confirmed_at, tasks, and
      // facts alone. See supabase/migrations/0058_update_confirmed_document.sql.
      update_confirmed_document: {
        Args: {
          p_document_id: string;
          p_family_id: string;
          p_title: string;
          p_summary: string;
          p_document_type: string;
          p_category: string;
          p_persons: ConfirmRpcPerson[];
          p_organizations: ConfirmRpcOrganization[];
          p_embeddings: ConfirmRpcEmbedding[];
          p_label_embeddings: ConfirmRpcLabelEmbedding[];
          p_entities: ConfirmRpcEntity[];
          p_pipeline_version: number;
        };
        Returns: UpdateDocumentRpcResult;
      };
      // get_family_invite_info — family name for a valid invite token
      // (works signed-out; holding the token is the authorization).
      // See supabase/migrations/0029_family_invites.sql.
      get_family_invite_info: {
        Args: { p_token: string };
        Returns: { status: string; family_name?: string };
      };
      // get_family_invite_merge_preview — a safe summary before moving an
      // owned one-person family into an invited family.
      // See supabase/migrations/0054_family_invite_merge.sql.
      get_family_invite_merge_preview: {
        Args: { p_token: string };
        Returns: {
          status: string;
          source_family_name?: string;
          document_count?: number;
          task_count?: number;
          calendar_event_count?: number;
          member_count?: number;
          collection_count?: number;
          target_adult_count?: number;
          fingerprint?: string;
          processing_document_count?: number;
        };
      };
      // accept_family_invite — join the invite's family as a member.
      // See supabase/migrations/0029_family_invites.sql.
      accept_family_invite: {
        Args: { p_token: string };
        Returns: {
          status: string;
          family_id?: string;
          family_name?: string;
          notification_id?: string;
        };
      };
      // merge_owned_family_into_invite — transfers a sole owner's family
      // data into an invited family, then deletes the empty source family.
      // See supabase/migrations/0054_family_invite_merge.sql.
      merge_owned_family_into_invite: {
        Args: { p_token: string; p_preview_fingerprint: string };
        Returns: {
          status: string;
          family_id?: string;
          family_name?: string;
          operation_id?: string;
          notification_id?: string;
        };
      };
      // lexical_search — German full-text search over embedding chunks.
      // See supabase/migrations/0027_fts_and_document_facts.sql.
      lexical_search: {
        Args: {
          p_query: string;
          p_family_id: string;
          p_limit?: number;
        };
        Returns: LexicalSearchRow[];
      };
      // fuzzy_fact_search — trigram lookup over document_facts.label, for
      // questions with a typo in the number's name ("Aktenzeihen").
      // See supabase/migrations/0060_fuzzy_fact_search.sql.
      fuzzy_fact_search: {
        Args: {
          p_family_id: string;
          p_terms: string[];
          p_threshold?: number;
          p_limit?: number;
        };
        Returns: FuzzyFactSearchRow[];
      };
      // claim_processing_jobs — atomically claim due pending jobs
      // (FOR UPDATE SKIP LOCKED). Service-role only.
      // See supabase/migrations/0025_processing_jobs.sql.
      claim_processing_jobs: {
        Args: { p_limit?: number };
        Returns: Database["public"]["Tables"]["processing_jobs"]["Row"][];
      };
      // reap_stale_processing_jobs — reset 'running' jobs that have been
      // stuck longer than the stale interval back to 'pending' (or 'dead'
      // when attempts are exhausted). Service-role only.
      // See supabase/migrations/0041_reap_stale_processing_jobs.sql.
      reap_stale_processing_jobs: {
        Args: { p_stale_interval?: string };
        Returns: { reaped_pending: number; marked_dead: number }[];
      };
      // replace_document_embeddings — transactional embedding replacement
      // for the reindex job. Service-role only.
      // See supabase/migrations/0026_pipeline_versions.sql.
      replace_document_embeddings: {
        Args: {
          p_document_id: string;
          p_family_id: string;
          p_embeddings: ConfirmRpcEmbedding[];
          p_pipeline_version: number;
        };
        Returns: {
          status: string;
          document_id: string;
          embedding_count: number;
        };
      };
      // semantic_search — pgvector cosine similarity search RPC.
      // See supabase/migrations/0006_semantic_search_rpc.sql.
      // SECURITY INVOKER (RLS enforced). Returns top-k confirmed-document
      // chunks ranked by cosine similarity (1 - <=>).
      semantic_search: {
        Args: {
          p_query_embedding: string; // pgvector text format "[v1,v2,...]"
          p_family_id: string;
          p_limit?: number;
        };
        Returns: SemanticSearchRow[];
      };
      // semantic_node_search — cosine similarity search on knowledge_nodes.label_embedding
      // See supabase/migrations/0016_semantic_node_search_rpc.sql
      semantic_node_search: {
        Args: {
          p_query_embedding: string;
          p_family_id: string;
          p_limit?: number;
          p_threshold?: number;
        };
        Returns: {
          id: string;
          type: string;
          label: string;
          score: number;
        }[];
      };
      scheduler_token_valid: {
        Args: { p_token: string };
        Returns: boolean;
      };
      scheduler_status: {
        Args: Record<string, never>;
        Returns: {
          jobs: { name: string; schedule: string; active: boolean }[];
          runs: { jobname: string; status: string; return_message: string | null; start_time: string; end_time: string | null }[];
          responses: { id: number; status_code: number | null; timed_out: boolean | null; error_msg: string | null; content: string | null; created: string }[];
        };
      };
      replace_document_graph: {
        Args: {
          p_document_id: string;
          p_family_id: string;
          p_title: string;
          p_persons?: ConfirmRpcPerson[];
          p_organizations?: ConfirmRpcOrganization[];
          p_label_embeddings?: ConfirmRpcLabelEmbedding[];
        };
        Returns: string;
      };
      graph_traversal: {
        Args: {
          p_family_id: string;
          p_patterns: string[];
          p_query_embedding?: string | null;
          p_semantic_threshold?: number;
          p_semantic_limit?: number;
          p_max_hops?: number;
        };
        Returns: {
          seeds: { id: string; similarity: number | null }[];
          edges: {
            id: string;
            source_node_id: string;
            target_node_id: string;
            source_document_id: string | null;
            confidence: number | null;
            confirmed: boolean;
          }[];
          nodes: {
            id: string;
            type: string;
            label: string;
            document_id: string | null;
          }[];
        };
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type DatabaseSchema = Database["public"];

export type PushDelivery = {
  id: string; device_id: string; user_id: string; family_id: string; event_key: string;
  kind: "document_ready" | "document_failed" | "task_assigned" | "task_accepted" | "daily";
  document_id: string | null; task_id: string | null;
  state: "pending" | "sending" | "ticket" | "sent" | "failed";
  attempts: number; retry_at: string; receipt_id: string | null; created_at: string;
};
