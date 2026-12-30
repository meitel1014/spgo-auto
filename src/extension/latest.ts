export function joinLatest(task: (isLatest: () => boolean) => Promise<void>): () => Promise<void> {
  let started = 0;
  let latest = Promise.resolve();
  return () => {
    const own = ++started;
    const isLatest = () => own === started;
    const running: Promise<void> = task(isLatest).then(
      () => (isLatest() ? undefined : latest),
      (error: unknown) => {
        if (isLatest()) throw error;
        return latest;
      },
    );
    latest = running;
    return running;
  };
}
