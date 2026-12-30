import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void) {
  window.socket.on('connect', onChange);
  window.socket.on('disconnect', onChange);
  return () => {
    window.socket.off('connect', onChange);
    window.socket.off('disconnect', onChange);
  };
}

export function useConnected(): boolean {
  return useSyncExternalStore(subscribe, () => window.socket.connected);
}
