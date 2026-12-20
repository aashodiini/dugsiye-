// Money is whole USD cents (ADR 0003). Safe to import from client and server code.

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatCents(cents: number): string {
  return usd.format(cents / 100);
}

// For an amount field: 2550 → "25.50".
export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

// Reads what a person types ("25", "25.5", "$1,025.50") without ever doing
// arithmetic on fractions. Returns null for anything else, including zero.
export function parseDollars(input: string): number | null {
  const match = /^\$?(\d{1,3}(?:,\d{3})+|\d{1,6})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const cents = Number(match[1].replace(/,/g, "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents > 0 && cents <= 99_999_999 ? cents : null;
}
