const MESSAGE = '応答を待つ間にサーバーとの接続が切れました。つながったら結果を確かめて、必要ならもう一度操作してください';

export function untilDisconnected<T>(response: Promise<T>): Promise<T> {
  let giveUp = () => {};
  const disconnected = new Promise<never>((_, reject) => {
    giveUp = () => reject(new Error(MESSAGE));
  });
  window.socket.on('disconnect', giveUp);
  return Promise.race([response, disconnected]).finally(() => window.socket.off('disconnect', giveUp));
}
