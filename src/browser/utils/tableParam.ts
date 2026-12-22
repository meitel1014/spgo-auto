export function tableParam(): number | null {
  const raw = new URLSearchParams(window.location.search).get('table');
  const value = Number(raw);
  return raw !== null && Number.isInteger(value) && value >= 1 ? value : null;
}
