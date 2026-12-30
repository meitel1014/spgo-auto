import { useState, type KeyboardEvent } from 'react';

export function WaveNameField(props: {
  name: string | undefined;
  autoName: string;
  autoFocus: boolean;
  onSave: (name: string) => void;
}) {
  const { name = '', autoName, autoFocus, onSave } = props;
  const [draft, setDraft] = useState(name);
  const changed = draft.trim() !== name;

  const onKeyDown = (e: KeyboardEvent) => {
    // Safari では、変換を確定する Enter が isComposing にならず、keyCode 229 で届く
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && changed) onSave(draft);
  };

  return (
    <div className="row wave-name">
      <label>
        名前
        <input
          type="text"
          value={draft}
          placeholder={autoName}
          autoFocus={autoFocus}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
      </label>
      <button disabled={!changed} onClick={() => onSave(draft)}>
        保存
      </button>
    </div>
  );
}
