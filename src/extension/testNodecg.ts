import type { NodeCG } from './nodecg';

type Acknowledge = (error: string | null, result?: unknown) => void;

export function createTestNodecg(initial: Record<string, unknown>) {
  const replicants: Record<string, { value?: unknown }> = Object.fromEntries(
    Object.entries(initial).map(([name, value]) => [name, { value }]),
  );
  const listeners: Record<string, (data: unknown, ack: Acknowledge) => void> = {};
  const nodecg = {
    Logger: class {
      info() {}
      error() {}
    },
    Replicant: (name: string) => (replicants[name] ??= {}),
    listenFor: (name: string, listener: (typeof listeners)[string]) => (listeners[name] = listener),
  };
  return {
    nodecg: nodecg as unknown as NodeCG,
    valueOf: <T>(name: string) => replicants[name]?.value as T,
    setValue: (name: string, value: unknown) => {
      (replicants[name] ??= {}).value = value;
    },
    send: (name: string, data: unknown = null) => new Promise<string | null>((resolve) => listeners[name](data, resolve)),
    ask: (name: string, data: unknown = null) =>
      new Promise<unknown>((resolve, reject) =>
        listeners[name](data, (error, result) => (error === null ? resolve(result) : reject(new Error(error)))),
      ),
  };
}
