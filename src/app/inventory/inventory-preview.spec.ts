import { describe, expect, it } from 'vitest';
import { allocateCharge, parseMoneyCents, previewReceipt } from './inventory-preview';

describe('inventory receipt preview', () => {
  it('uses integer cents and the same deterministic largest-remainder tie break', () => {
    const preview = previewReceipt([
      { id: 'b', quantity: '1', unitPrice: '0.01', discount: '0' },
      { id: 'a', quantity: '1', unitPrice: '0.01', discount: '0' },
      { id: 'c', quantity: '1', unitPrice: '0.01', discount: '0' },
    ], 2n, 0n);
    expect(preview?.lines.map((line) => [line.id, line.chargeCents])).toEqual([
      ['b', 1n], ['a', 1n], ['c', 0n],
    ]);
    expect(preview?.totalCents).toBe(5n);
  });

  it('rejects invalid totals and charges without an eligible line subtotal', () => {
    expect(parseMoneyCents('1,000.00')).toBeNull();
    expect(allocateCharge(1n, [{ id: 'free', subtotalCents: 0n }])).toBeNull();
    expect(previewReceipt([
      { id: 'free', quantity: '1', unitPrice: '1.00', discount: '1.01' },
    ], 0n, 0n)).toBeNull();
  });
});
