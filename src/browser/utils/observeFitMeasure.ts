export function observeFitMeasure(target: Element, measure: () => void): () => void {
  let cancelled = false;
  const run = () => {
    if (!cancelled) measure();
  };
  const raf = requestAnimationFrame(run);
  const observer = new ResizeObserver(run);
  observer.observe(target);
  return () => {
    cancelled = true;
    cancelAnimationFrame(raf);
    observer.disconnect();
  };
}
