export type FinalStatus = "CONFIRMED" | "DECLINED" | "NO_RESPONSE" | "ESCALATED";

export interface Campaign {
  id: string;
  created_at: string;
  file_name: string | null;
  status: "active" | "completed" | "rejected";
  errors: string[];
  summary_text: string | null;
  summary_sent_at: string | null;
  completed_at: string | null;
}

export interface Invitation {
  id: string;
  campaign_id: string;
  created_at: string;
  invite_id: string;
  creator_id: string;
  creator_name: string | null;
  creator_email: string;
  niche: string | null;
  standard_fee: number;
  max_fee: number;
  campaign_name: string | null;
  deliverables: string | null;
  post_deadline: string | null;
  manager_email: string;
  state: "awaiting_reply" | "final";
  status: FinalStatus | null;
  current_offer: number;
  agreed_fee: number | null;
  countered_with_max: boolean;
  clarification_asked: boolean;
  reminder_sent: boolean;
  opted_out: boolean;
  awaiting_since: string;
  outcome_reason: string | null;
  version: number;
}

export type MessageKind =
  | "offer"
  | "reminder"
  | "clarify"
  | "counter"
  | "confirm"
  | "decline"
  | "holding"
  | "escalation"
  | "summary"
  | "bounce"
  | "file_error"
  | "reply";

export interface Message {
  id: string;
  created_at: string;
  campaign_id: string | null;
  invitation_id: string | null;
  direction: "out" | "in";
  kind: MessageKind;
  to_email: string | null;
  from_email: string | null;
  subject: string | null;
  body: string | null;
  provider_id: string | null;
  delivery: string | null;
  ai: unknown;
}

/** One creator row from the roster's Creators sheet. */
export interface CreatorRow {
  creator_id: string;
  name: string;
  email: string;
  niche: string;
  standard_fee: number;
  max_fee: number;
}

/** One invitation row from the roster's Invitations sheet. */
export interface InvitationRow {
  invite_id: string;
  creator_id: string;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
}

/** What the AI step extracts from a creator's reply. */
export interface ReplyAnalysis {
  intent: "accept" | "decline" | "counter" | "unclear" | "opt_out";
  fee: number | null;
  asks_exclusivity: boolean;
  asks_usage_rights: boolean;
  summary: string;
  source: "ai" | "fallback";
}
