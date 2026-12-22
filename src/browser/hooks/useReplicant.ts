import { useEffect, useState } from 'react';
import type { ReplicantMap } from '../../nodecg/replicants';

export function useReplicant<T extends keyof ReplicantMap>(name: T): ReplicantMap[T] | undefined {
  const [value, setValue] = useState<ReplicantMap[T] | undefined>(undefined);
  useEffect(() => {
    const replicant = nodecg.Replicant(name);
    const handleChange = (newValue: ReplicantMap[T] | undefined) =>
      setValue(newValue === undefined ? undefined : (JSON.parse(JSON.stringify(newValue)) as ReplicantMap[T]));
    replicant.on('change', handleChange);
    return () => {
      replicant.removeListener('change', handleChange);
    };
  }, [name]);
  return value;
}
