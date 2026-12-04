import type { CoreState } from './neuralState';

export const hologramStates = [
  'idle',
  'greeting',
  'listening',
  'preparing',
  'thinking',
  'responding',
  'working',
  'executing_tool',
  'success',
  'warning',
  'error',
  'offline',
] as const;

export type HologramState = (typeof hologramStates)[number];

export const hologramStateLabels: Record<HologramState, string> = {
  idle: 'IDLE',
  greeting: 'GREETING',
  listening: 'LISTENING',
  preparing: 'PREPARING',
  thinking: 'THINKING',
  responding: 'RESPONDING',
  working: 'WORKING',
  executing_tool: 'EXECUTING TOOL',
  success: 'SUCCESS',
  warning: 'WARNING',
  error: 'ERROR',
  offline: 'OFFLINE',
};

export function hologramStateForCore(
  state: CoreState,
  listening: boolean,
  workflowActive: boolean,
): HologramState {
  if (state === 'offline') return 'offline';
  if (state === 'error') return 'error';
  if (state === 'warning' || state === 'awaiting_approval') return 'warning';
  if (state === 'task_completed') return 'success';
  if (state === 'tool_running') return 'executing_tool';
  if (state === 'responding') return 'responding';
  if (state === 'memory_retrieval') return 'working';
  if (state === 'thinking') return workflowActive ? 'working' : 'thinking';
  if (state === 'initializing') return workflowActive ? 'working' : 'preparing';
  if (state === 'standby' && listening) return 'listening';
  if (state === 'standby' && workflowActive) return 'working';
  return 'idle';
}
