import { useEffect, useRef, useState, type HTMLAttributes } from 'react';
import { observeFitMeasure } from '../utils/observeFitMeasure';

type Props = {
  text: string;
  align?: 'left' | 'right' | 'center';
} & Omit<HTMLAttributes<HTMLDivElement>, 'children'>;

export function FitText({ text, align = 'left', ...rest }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const container = containerRef.current;
    const inner = innerRef.current;
    if (!container || !inner) return;

    return observeFitMeasure(inner, () => {
      container.style.height = 'auto';
      const contentWidth = inner.scrollWidth;
      const availableWidth = container.clientWidth;
      const contentHeight = inner.scrollHeight;
      const availableHeight = container.parentElement?.clientHeight ?? 0;

      let next = 1;
      if (contentWidth > availableWidth && contentWidth > 0) {
        next = Math.min(next, availableWidth / contentWidth);
      }
      if (availableHeight > 0 && contentHeight > availableHeight) {
        next = Math.min(next, availableHeight / contentHeight);
      }
      setScale(next);
      container.style.height = `${contentHeight * next}px`;
    });
  }, [text]);

  const origin = align === 'right' ? 'right top' : align === 'center' ? 'center top' : 'left top';

  return (
    <div ref={containerRef} {...rest}>
      <span
        ref={innerRef}
        style={{
          display: 'inline-block',
          whiteSpace: 'nowrap',
          transform: `scale(${scale})`,
          transformOrigin: origin,
        }}
      >
        {text}
      </span>
    </div>
  );
}
