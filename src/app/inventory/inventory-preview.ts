export interface ReceiptPreviewLineInput {
  id: string;
  quantity: string;
  unitPrice: string;
  discount: string;
}

export interface ReceiptPreviewLine {
  id: string;
  subtotalCents: bigint;
  chargeCents: bigint;
}

export interface ReceiptPreview {
  lines: ReceiptPreviewLine[];
  subtotalCents: bigint;
  chargeCents: bigint;
  totalCents: bigint;
}

export function parseMoneyCents(value: string): bigint | null {
  const match = /^(0|[1-9]\d{0,8})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
}

function roundedProduct(quantity: string, unitPriceCents: bigint): bigint | null {
  const match = /^(0|[1-9]\d{0,8})(?:\.(\d{1,9}))?$/.exec(quantity.trim());
  if (!match) return null;
  if (BigInt(match[1] + (match[2] ?? '')) === 0n) return null;
  const scale = 10n ** BigInt(match[2]?.length ?? 0);
  const quantityInteger = BigInt(match[1] + (match[2] ?? ''));
  return (quantityInteger * unitPriceCents + scale / 2n) / scale;
}

export function allocateCharge(
  amountCents: bigint,
  lines: ReadonlyArray<{ id: string; subtotalCents: bigint }>,
): Map<string, bigint> | null {
  const eligible = lines.filter((line) => line.subtotalCents > 0n);
  const totalWeight = eligible.reduce((sum, line) => sum + line.subtotalCents, 0n);
  if (!totalWeight) return amountCents === 0n ? new Map() : null;
  const shares = eligible.map((line) => {
    const product = amountCents * line.subtotalCents;
    return { id: line.id, amount: product / totalWeight, remainder: product % totalWeight };
  });
  let remaining = amountCents - shares.reduce((sum, share) => sum + share.amount, 0n);
  shares.sort((left, right) => left.remainder === right.remainder
    ? left.id < right.id ? -1 : left.id > right.id ? 1 : 0
    : left.remainder > right.remainder ? -1 : 1);
  for (let index = 0; remaining > 0n; index++, remaining--) shares[index].amount++;
  return new Map(shares.map((share) => [share.id, share.amount]));
}

export function previewReceipt(
  source: ReadonlyArray<ReceiptPreviewLineInput>,
  chargeAmountCents: bigint,
  taxCents: bigint,
): ReceiptPreview | null {
  const lines: ReceiptPreviewLine[] = [];
  for (const line of source) {
    const unitPriceCents = parseMoneyCents(line.unitPrice);
    const discountCents = parseMoneyCents(line.discount);
    const gross = unitPriceCents === null ? null : roundedProduct(line.quantity, unitPriceCents);
    if (gross === null || discountCents === null || discountCents > gross) return null;
    lines.push({ id: line.id, subtotalCents: gross - discountCents, chargeCents: 0n });
  }
  const allocation = allocateCharge(chargeAmountCents, lines);
  if (!allocation) return null;
  for (const line of lines) line.chargeCents = allocation.get(line.id) ?? 0n;
  const subtotalCents = lines.reduce((sum, line) => sum + line.subtotalCents, 0n);
  return {
    lines,
    subtotalCents,
    chargeCents: chargeAmountCents,
    totalCents: subtotalCents + taxCents + chargeAmountCents,
  };
}
