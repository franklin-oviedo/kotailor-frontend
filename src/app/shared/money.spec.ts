import { formatDop } from './money';

describe('Dominican peso formatting', () => {
  it('uses DOP$ while preserving grouping, decimals and negative values', () => {
    expect(formatDop(123456)).toBe('DOP$1,234.56');
    expect(formatDop(-123456)).toBe('-DOP$1,234.56');
    expect(formatDop(0)).toBe('DOP$0.00');
  });
});
