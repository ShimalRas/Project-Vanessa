import type { CoreState } from './neuralState';

export const hudStates = [
  'idle',
  'greeting',
  'listening',
  'preparing',
  'thinking',
  'memory_retrieval',
  'responding',
  'working',
  'executing_tool',
  'awaiting_approval',
  'success',
  'warning',
  'error',
  'offline',
] as const;

export type HudState = (typeof hudStates)[number];

export const hudStateLabels: Record<HudState, string> = {
  idle: 'IDLE',
  greeting: 'GREETING',
  listening: 'LISTENING',
  preparing: 'PREPARING',
  thinking: 'THINKING',
  memory_retrieval: 'MEMORY RETRIEVAL',
  responding: 'RESPONDING',
  working: 'WORKING',
  executing_tool: 'EXECUTING TOOL',
  awaiting_approval: 'AWAITING APPROVAL',
  success: 'SUCCESS',
  warning: 'WARNING',
  error: 'ERROR',
  offline: 'OFFLINE',
};

export function hudStateForCore(
  state: CoreState,
  listening: boolean,
  workflowActive: boolean,
): HudState {
  if (state === 'offline') return 'offline';
  if (state === 'error') return 'error';
  if (state === 'warning') return 'warning';
  if (state === 'awaiting_approval') return 'awaiting_approval';
  if (state === 'task_completed') return 'success';
  if (state === 'tool_running') return 'executing_tool';
  if (state === 'responding') return 'responding';
  if (state === 'memory_retrieval') return 'memory_retrieval';
  if (state === 'thinking') return workflowActive ? 'working' : 'thinking';
  if (state === 'initializing') return workflowActive ? 'working' : 'preparing';
  if (state === 'standby' && listening) return 'listening';
  if (state === 'standby' && workflowActive) return 'working';
  return 'idle';
}
