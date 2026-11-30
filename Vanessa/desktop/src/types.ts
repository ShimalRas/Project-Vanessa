export type Page =
  | 'hub'
  | 'communication'
  | 'workspace'
  | 'projects'
  | 'knowledge'
  | 'memory'
  | 'tasks'
  | 'tools'
  | 'system'
  | 'performance'
  | 'intelligence'
  | 'settings';
export interface Conversation {
  id: string;
  title: string;
  updated_at: string;
  created_at: string;
  revision: number;
}
export interface Message {
  id: number | string;
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
  source?: string;
}
export interface ConversationDetail {
  conversation: Conversation;
  messages: Message[];
}
export interface ModelStatus {
  mode: string;
  provider: string;
  model: string;
  available: boolean;
  cloud_enabled: boolean;
  automatic_fallback: boolean;
  detail?: string;
}
export interface Approval {
  id: string;
  tool: string;
  description: string;
  arguments: Record<string, unknown>;
  target: string;
  permission: string;
  expires_in_seconds: number;
}
export interface Completion {
  content: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
}
export interface RunState {
  workflow?: {
    id: string;
    status: string;
    project_name?: string;
    title?: string;
    task_id?: string;
  };
  stage?: string;
  tool_name?: string;
  tool_results?: ToolResult[];
  tool_operation?: { tool?: string; permission?: string; decision?: string };
  id: string;
  conversation_id: string;
  status: string;
  last_event_id: number;
  pending_approval: Approval | null;
  partial: string;
  result: Completion | null;
  error: { message: string } | null;
}
export interface StreamEvent {
  id: number;
  event: string;
  data: Record<string, unknown>;
}
export interface ToolResult {
  tool: string;
  status: string;
  message: string;
  data: Record<string, unknown>;
  duration_ms: number;
  audit_id?: string;
  permission?: string;
  decision?: string;
  error_code?: string;
}
export interface Workspace {
  id: string;
  path: string;
}
export interface ToolInfo {
  name: string;
  description: string;
  permission: string;
  timeout_seconds: number;
  input_schema: Record<string, unknown>;
}
export interface ToolCatalog {
  enabled: boolean;
  tools: ToolInfo[];
  applications: string[];
  desktop_confirmation: boolean;
  capabilities?: {
    tools: { name: string; status: string; permission: string; automatic_when_explicit: boolean }[];
    browsers: string[];
    default_browser_approved: boolean;
    website_aliases: Record<string, string>;
    unimplemented: string[];
  };
}
export interface Audit {
  id: string;
  tool: string;
  timestamp: string;
  permission: string;
  decision: string;
  status: string;
  duration_ms: number;
  error_code: string | null;
  arguments: Record<string, unknown>;
  summary: Record<string, unknown>;
}
export type MemoryCategory = 'personal' | 'relationship' | 'project' | 'episodic' | 'knowledge';
export interface Memory {
  id: string;
  content: string;
  category: MemoryCategory;
  kind: 'factual' | 'fiction';
  importance: number;
  verification: string;
  source: string;
  source_session_id: string | null;
  source_message_id: number | null;
  created_at: string;
  updated_at: string;
}
export interface MemoryDraft {
  content: string;
  category: MemoryCategory;
  kind: 'factual' | 'fiction';
  importance: number;
}
export interface Personality {
  affection: boolean;
  affection_level: number;
  nurturing_intensity: number;
  playfulness: number;
  assertiveness: number;
  romantic_expressiveness: number;
  technical_formality: number;
}
export interface ConversationPreferences {
  history_turns: number;
  temperature: number;
  tools_enabled: boolean;
}
export interface Preferences {
  personality: Personality;
  conversation: ConversationPreferences;
  privacy: Record<string, string | boolean>;
}
