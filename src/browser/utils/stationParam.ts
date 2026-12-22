export function stationParam(): number | null {
  const raw = new URLSearchParams(window.location.search).get('station');
  const value = Number(raw);
  return raw !== null && Number.isInteger(value) && value >= 1 ? value : null;
}
