import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";

import { setReasoningLevels } from "Features/chat/chatSlice";

import {
  describeRelayError,
  fetchReasoningLevels,
} from "Features/assistantRelay/services/assistantRelayClient";

// Levels of reflection offered by the relay ([{ id, label, model,
// reasoningEffort, isDefault }]), shared with the chat (chatSlice). Loaded
// when `enabled` and not known yet.
export default function useReasoningLevels({ enabled = true } = {}) {
  const dispatch = useDispatch();
  const levels = useSelector((s) => s.chat.reasoningLevels);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const known = levels.length > 0;

  useEffect(() => {
    if (!enabled || known) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const list = await fetchReasoningLevels();
        if (!cancelled) dispatch(setReasoningLevels(list));
      } catch (e) {
        if (!cancelled)
          setError(e?.code ? describeRelayError(e) : (e?.message ?? "Erreur"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, known, dispatch]);

  return { levels, loading, error };
}
