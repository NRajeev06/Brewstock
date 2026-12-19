import { useEffect, useState } from "react";
import { apiError, quoteOrder } from "./api";

export const formatMoney = (value, currency = "₹") => value == null ? "—" : currency + Number(value).toFixed(2);

export function useOrderQuote(payload, enabled, cafeId, publicOrder = false) {
  const key = enabled ? JSON.stringify(payload) : "";
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!key) return;
    const signal = new AbortController();
    const timer = setTimeout(() => {
      quoteOrder(JSON.parse(key), cafeId, publicOrder, signal.signal)
        .then(data => { if (!signal.signal.aborted) setResult({ key, attempt, data }); })
        .catch(error => { if (!signal.signal.aborted) setResult({ key, attempt, error: apiError(error) }); });
    }, 180);
    return () => { signal.abort(); clearTimeout(timer); };
  }, [key, attempt, cafeId, publicOrder]);
  const fresh = result?.key === key && result.attempt === attempt;
  return { quote: fresh ? result.data : null, error: fresh ? result.error : "", pending: Boolean(key && !fresh),
    retry: () => setAttempt(n => n + 1) };
}
