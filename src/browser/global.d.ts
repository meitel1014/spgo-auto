import { CreateNodecgInstance } from 'ts-nodecg/browser';
import type { ReplicantMap } from '../nodecg/replicants';
import type { MessageMap } from '../nodecg/messages';
import type { BundleName } from '../../bundleName.mts';
import type { BundleConfig } from '../schemas';

declare global {
  interface Window {
    token?: string;
    socket: {
      connected: boolean;
      sendBuffer: unknown[];
      on(event: 'connect' | 'disconnect', listener: () => void): void;
      off(event: 'connect' | 'disconnect', listener: () => void): void;
    };
  }
  const nodecg: CreateNodecgInstance<BundleName, BundleConfig, ReplicantMap, MessageMap>;
}

