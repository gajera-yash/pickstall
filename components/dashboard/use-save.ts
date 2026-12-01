"use client";

import { useRef, useState, useTransition } from "react";

/**
 * Runs an editor's save and shows its result as soon as it arrives. `useActionState` keeps the
 * result back until the page refresh that comes with it has loaded too, so on a slow connection the
 * editor kept spinning on work that was already saved (QA #51). One save runs at a time.
 */
export function useSave<State>(save: (data: FormData) => Promise<State>, initial: State): { state: State; pending: boolean; submit: (data: FormData) => Promise<void> } {
  const [result, setResult] = useState<{ state: State }>({ state: initial });
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const [, startTransition] = useTransition();

  const submit = async (data: FormData) => {
    if (running.current) return;
    running.current = true;
    setPending(true);
    try {
      setResult({ state: await save(data) });
    } catch (error) {
      // Thrown inside a transition, as before: a redirect (the session ended) still redirects, and a
      // real failure still reaches the error page.
      startTransition(() => {
        throw error;
      });
    } finally {
      running.current = false;
      setPending(false);
    }
  };

  return { state: result.state, pending, submit };
}
