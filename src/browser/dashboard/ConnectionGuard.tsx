import { useEffect, type ReactNode } from 'react';
import { useConnected } from '@/browser/hooks/useConnected';

const OFFLINE_MESSAGE = 'サーバーに接続していません。つながるまで操作できません';

export function ConnectionGuard({ children }: { children: ReactNode }) {
  const connected = useConnected();

  useEffect(() => {
    // 字形は Google Fonts から必要な分だけ届くので、回線ごと切れてからでは読み込めない
    void document.fonts.load("700 1em 'Noto Sans JP'", OFFLINE_MESSAGE);
  }, []);

  useEffect(() => {
    // 切断と同時に送った操作が残っていると、再接続したときに実行される
    const discardUnsent = () => {
      window.socket.sendBuffer = [];
    };
    window.socket.on('disconnect', discardUnsent);
    return () => window.socket.off('disconnect', discardUnsent);
  }, []);

  return (
    <>
      {!connected && (
        <p className="offline" role="alert">
          {OFFLINE_MESSAGE}
        </p>
      )}
      <fieldset className="connection-guard" disabled={!connected}>
        {children}
      </fieldset>
    </>
  );
}
