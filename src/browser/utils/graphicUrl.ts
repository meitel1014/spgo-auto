export function graphicUrl(table: number): string {
  const key = window.token ? `&key=${encodeURIComponent(window.token)}` : '';
  return `${window.location.origin}/bundles/${nodecg.bundleName}/graphics/battle.html?table=${table}${key}`;
}
