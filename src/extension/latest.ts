export function createTurns(): () => () => boolean {
  let started = 0;
  let adopted = 0;
  return () => {
    const own = ++started;
    return () => {
      if (own < adopted) return false;
      adopted = own;
      return true;
    };
  };
}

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
