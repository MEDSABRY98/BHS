'use client';

// A search box that keeps what you type to itself and tells the page only when you pause,
// so a long list is not drawn again on every letter. Enter sends it at once.
import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onSearch: (value: string) => void;
  delay?: number;
};

export default function SearchInput({ value, onSearch, delay = 250, onKeyDown, type = 'text', ...rest }: Props) {
  const [text, setText] = useState(value);
  const sent = useRef(value);
  const search = useRef(onSearch);
  search.current = onSearch;

  const send = (next: string) => {
    if (next === sent.current) return;
    sent.current = next;
    search.current(next);
  };

  // the page changed the value itself (for example cleared it)
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setText(value);
  }, [value]);

  useEffect(() => {
    const timer = setTimeout(() => send(text), delay);
    return () => clearTimeout(timer);
  }, [text, delay]);

  return (
    <input
      {...rest}
      type={type}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') send(text);
        onKeyDown?.(e);
      }}
    />
  );
}
