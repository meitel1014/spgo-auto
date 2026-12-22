// ダッシュボードに埋め込まれたパネルには token が入らず、親ウィンドウだけが持つ
export function loginKey(): string | undefined {
  return window.token ?? window.top?.token;
}

export function graphicUrl(station: number): string {
  const token = loginKey();
  const key = token ? `&key=${encodeURIComponent(token)}` : '';
  return `${window.location.origin}/bundles/${nodecg.bundleName}/graphics/battle.html?station=${station}${key}`;
}
