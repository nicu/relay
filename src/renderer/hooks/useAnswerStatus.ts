import { useEffect, useRef, useState } from 'react';
import { activeTurnOf } from '../../shared/assistant';
import { useStore } from './useStore';

/**
 * What a screen reader hears about the chat's answer (a polite live
 * region): `Answering…` while a turn runs, then `Answer ready`.
 */
export function useAnswerStatus(conversationId: string | undefined) {
  const turns = useStore('assistant.turns');
  const writing = !!conversationId && !!activeTurnOf(turns, conversationId);
  const was = useRef(writing);
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (writing && !was.current) setStatus('Answering…');
    if (!writing && was.current) setStatus('Answer ready');
    was.current = writing;
  }, [writing]);
  // Said once: empty again after a moment, so it isn't read out of place.
  useEffect(() => {
    if (status !== 'Answer ready') return;
    const timer = setTimeout(() => setStatus(''), 5000);
    return () => clearTimeout(timer);
  }, [status]);
  return status;
}
