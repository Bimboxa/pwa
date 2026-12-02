// Display helpers of the AI sessions trace.

// 1234 → "1,2 k", 1234567 → "1,23 M".
export function formatTokens(count) {
  const n = Number(count) || 0;
  if (n >= 1_000_000)
    return `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} M`;
  if (n >= 1_000)
    return `${(n / 1_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} k`;
  return String(n);
}

// cost: { micros, currency, complete } (micro-units priced by the relay).
export function formatCost(cost) {
  const micros = Number(cost?.micros) || 0;
  const amount = (micros / 1_000_000).toLocaleString("fr-FR", {
    style: "currency",
    currency: cost?.currency ?? "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: micros > 0 && micros < 100_000 ? 4 : 2,
  });
  // The relay could not price every call: a floor, not the full cost.
  return cost?.complete === false ? `≥ ${amount}` : amount;
}

// Compact amount for chips: 12000000 micros → "12.00€".
export function formatCostMicrosShort(micros) {
  return `${((Number(micros) || 0) / 1_000_000).toFixed(2)}€`;
}

export function sumAiSessions(sessions) {
  const total = {
    count: sessions?.length ?? 0,
    inputTokens: 0,
    outputTokens: 0,
    cost: { micros: 0, currency: "EUR", complete: true },
  };
  for (const session of sessions ?? []) {
    total.inputTokens += session.usage?.inputTokens ?? 0;
    total.outputTokens += session.usage?.outputTokens ?? 0;
    total.cost.micros += session.cost?.micros ?? 0;
    if (session.cost?.complete === false) total.cost.complete = false;
  }
  return total;
}
