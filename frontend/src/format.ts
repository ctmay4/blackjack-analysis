/** Shared display formatting for currency and percentages. */

export const money = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    value,
  );
export const signedMoney = (value: number) =>
  `${value > 0 ? "+" : ""}${money(value)}`;
/** Currency with an explicit sign except at zero (history profit totals). */
export const signedCurrency = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    signDisplay: "exceptZero",
  }).format(value);
export const percent = (value: number) => `${Math.round(value * 100)}%`;
export const percentOf = (correct: number, decisions: number) =>
  decisions ? `${Math.round((correct / decisions) * 100)}%` : "—";
