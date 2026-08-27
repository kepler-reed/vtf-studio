import { useEffect, useRef } from 'react';

interface Props { message: string | null; kind?: 'info' | 'success' | 'error'; }

/** Minimal auto-dismissing toast. */
export default function Toast({ message, kind = 'info' }: Props) {
  const prev = useRef('');
  useEffect(() => {
    if (message && message !== prev.current) prev.current = message;
  }, [message]);
  if (!message) return null;
  const base = message.startsWith('toast.') ? '' : null;
  return (
    <div className={`toast toast--${kind} ${message ? 'toast--show' : ''}`} key={message}>
      {message}
    </div>
  );
}
