export interface Milestone {
  title: string;
  completed: boolean;
  due_date: string | null;
}
export interface Project {
  id: string;
  name: string;
  description: string;
  category: string;
  workspace_id: string | null;
  repository_path: string | null;
  notes: string;
  milestones: Milestone[];
  status: string;
  priority: string;
  deadline: string | null;
  conversation_ids: string[];
  memory_ids: string[];
  created_at: string;
  updated_at: string;
}
export interface Task {
  id: string;
  title: string;
  description: string;
  project_id: string | null;
  priority: string;
  status: string;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}
export interface ActivityItem {
  id: string;
  kind: string;
  target_id: string | null;
  created_at: string;
}
export interface Overview {
  projects: number;
  tasks: number;
  outstanding_tasks: number;
  documents: number;
  conversations: number;
  memory: {
    active: number;
    confirmed: number;
    candidates: number;
    deleted: number;
    by_category: Record<string, number>;
  };
  activity: ActivityItem[];
}
export interface Telemetry {
  sampled_at: string;
  cpu_percent: number | null;
  cpu_model: string | null;
  logical_cores: number | null;
  cpu_status: string;
  ram: { total_bytes: number; used_bytes: number; percent: number } | null;
  storage: { total_bytes: number; used_bytes: number; percent: number } | null;
  uptime_seconds: number | null;
  battery: { percent: number; plugged_in: boolean | null } | null;
  gpu: {
    available: boolean;
    name?: string;
    percent?: number | null;
    vram_used_mib?: number | null;
    vram_total_mib?: number | null;
    temperature_c?: number | null;
    reason?: string;
  };
  cpu_temperature_c: number | null;
  temperature_status: string;
  collection_ms: number;
  source: string;
}
export interface HubSource {
  kind: 'projects' | 'tasks' | 'documents' | 'memories';
  id: string;
  title: string;
}
export interface KnowledgeRoot {
  id: string;
  workspace_id: string;
  path: string;
  label: string;
  indexed_at: string | null;
  truncated: number;
}
export interface DocumentInfo {
  id: string;
  root_id: string;
  path: string;
  title: string;
  excerpt?: string;
  content?: string;
  indexed_at: string;
  modified_at: string;
  changed_since_index?: boolean;
  truncated?: boolean;
}
export interface Intelligence {
  available: boolean;
  model: string;
  models: { name: string; size: number | null; local: boolean }[];
  error: string | null;
  num_ctx: number;
  num_predict: number;
  temperature: number;
  history_turns: number;
  active_requests: number;
  last_inference: {
    model: string;
    input_tokens: number;
    output_tokens: number;
    duration_ms: number;
    generation_ms: number | null;
    created_at: string;
  } | null;
  generation_tokens_per_second: number | null;
  recent_errors: { message: string }[];
  last_request_ms: number | null;
  cloud_enabled: false;
  automatic_fallback: false;
}
