import { useEffect, useState, useSyncExternalStore } from 'react';
import { NeuralCoreController } from './neuralState';
import type { CoreInput, CoreState } from './neuralState';
const none = () => () => {};
const offline = (): CoreState => 'offline';
export function useCore(input: CoreInput) {
  const [controller, set] = useState<NeuralCoreController | null>(null);
  useEffect(() => {
    const c = new NeuralCoreController();
    set(c);
    return () => c.dispose();
  }, []);
  useEffect(
    () => controller?.update(input),
    [
      controller,
      input.connected,
      input.modelAvailable,
      input.active,
      input.partial,
      input.stage,
      input.approval,
      input.error,
      input.completionKey,
    ],
  );
  return useSyncExternalStore(controller?.subscribe ?? none, controller?.getSnapshot ?? offline);
}
