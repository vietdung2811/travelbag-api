import { ExpenseSplitType } from '../../shared/enums/expense-split-type.enum';
import {
  computeNetBalances,
  computeSplits,
  minimizeCashFlow,
} from './expense-math';

describe('expense-math', () => {
  describe('computeSplits', () => {
    it('splits equal amounts deterministically with remainder distributed by ascending userId', () => {
      const splits = computeSplits(100_000, ExpenseSplitType.Equal, [
        { userId: 'u3' },
        { userId: 'u1' },
        { userId: 'u2' },
      ]);

      expect(splits).toEqual([
        { userId: 'u1', amountMinor: 33_334, share: null },
        { userId: 'u2', amountMinor: 33_333, share: null },
        { userId: 'u3', amountMinor: 33_333, share: null },
      ]);
      expect(splits.reduce((acc, s) => acc + s.amountMinor, 0)).toBe(100_000);
    });

    it('validates exact splits sum strictly to total amountMinor', () => {
      const valid = computeSplits(150_000, ExpenseSplitType.Exact, [
        { userId: 'u2', amountMinor: 50_000 },
        { userId: 'u1', amountMinor: 100_000 },
      ]);

      expect(valid).toEqual([
        { userId: 'u1', amountMinor: 100_000, share: null },
        { userId: 'u2', amountMinor: 50_000, share: null },
      ]);

      expect(() =>
        computeSplits(150_000, ExpenseSplitType.Exact, [
          { userId: 'u1', amountMinor: 100_000 },
          { userId: 'u2', amountMinor: 49_999 },
        ]),
      ).toThrow('Exact split amounts must sum to the total expense amount.');
    });

    it('splits by shares using exact integer Hamilton remainder method with zero drift', () => {
      const splits = computeSplits(100, ExpenseSplitType.Shares, [
        { userId: 'u1', share: 1 },
        { userId: 'u2', share: 2 },
        { userId: 'u3', share: 3 },
      ]);

      expect(splits).toEqual([
        { userId: 'u1', amountMinor: 17, share: 1 },
        { userId: 'u2', amountMinor: 33, share: 2 },
        { userId: 'u3', amountMinor: 50, share: 3 },
      ]);
      expect(splits.reduce((acc, s) => acc + s.amountMinor, 0)).toBe(100);
    });

    it('rejects duplicate participants and non-integer amounts', () => {
      expect(() =>
        computeSplits(100.5, ExpenseSplitType.Equal, [{ userId: 'u1' }]),
      ).toThrow('Amount must be a positive integer.');

      expect(() =>
        computeSplits(100, ExpenseSplitType.Equal, [
          { userId: 'u1' },
          { userId: 'u1' },
        ]),
      ).toThrow('Each participant can appear only once in splits.');
    });
  });

  describe('computeNetBalances and minimizeCashFlow', () => {
    it('maintains zero-sum net balance across expenses and settlements', () => {
      const balances = computeNetBalances(
        ['u1', 'u2', 'u3'],
        [
          {
            paidBy: 'u1',
            amountMinor: 300_000,
            splits: [
              { userId: 'u1', amountMinor: 100_000 },
              { userId: 'u2', amountMinor: 100_000 },
              { userId: 'u3', amountMinor: 100_000 },
            ],
          },
          {
            paidBy: 'u2',
            amountMinor: 120_000,
            splits: [
              { userId: 'u1', amountMinor: 60_000 },
              { userId: 'u2', amountMinor: 60_000 },
            ],
          },
        ],
        [{ fromUserId: 'u3', toUserId: 'u1', amountMinor: 100_000 }],
      );

      expect(balances.reduce((acc, b) => acc + b.netMinor, 0)).toBe(0);
      expect(balances.find((b) => b.userId === 'u1')?.netMinor).toBe(40_000);
      expect(balances.find((b) => b.userId === 'u2')?.netMinor).toBe(-40_000);
      expect(balances.find((b) => b.userId === 'u3')?.netMinor).toBe(0);
    });

    it('uses DP bitmask for k <= 15 to achieve strictly fewer transfers than naive greedy', () => {
      const balances = [
        { userId: 'a', netMinor: 100 },
        { userId: 'b', netMinor: 60 },
        { userId: 'c', netMinor: 40 },
        { userId: 'd', netMinor: -70 },
        { userId: 'e', netMinor: -30 },
        { userId: 'f', netMinor: -60 },
        { userId: 'g', netMinor: -40 },
      ];

      const result = minimizeCashFlow(balances);
      expect(result.algorithm).toBe('dp-bitmask');
      expect(result.transfers).toHaveLength(4);

      const residual = new Map(balances.map((b) => [b.userId, b.netMinor]));
      for (const transfer of result.transfers) {
        residual.set(
          transfer.fromUserId,
          (residual.get(transfer.fromUserId) ?? 0) + transfer.amountMinor,
        );
        residual.set(
          transfer.toUserId,
          (residual.get(transfer.toUserId) ?? 0) - transfer.amountMinor,
        );
      }
      for (const value of residual.values()) {
        expect(value).toBe(0);
      }
    });

    it('falls back to greedy for k > 15 and clears every balance to zero', () => {
      const balances: Array<{ userId: string; netMinor: number }> = [];
      for (let index = 1; index <= 9; index += 1) {
        balances.push({ userId: `c${index}`, netMinor: index * 10_000 });
        balances.push({ userId: `d${index}`, netMinor: -index * 10_000 });
      }

      const result = minimizeCashFlow(balances);
      expect(result.algorithm).toBe('greedy');
      expect(result.transfers.length).toBeLessThanOrEqual(balances.length - 1);

      const residual = new Map(balances.map((b) => [b.userId, b.netMinor]));
      for (const transfer of result.transfers) {
        residual.set(
          transfer.fromUserId,
          (residual.get(transfer.fromUserId) ?? 0) + transfer.amountMinor,
        );
        residual.set(
          transfer.toUserId,
          (residual.get(transfer.toUserId) ?? 0) - transfer.amountMinor,
        );
      }
      for (const value of residual.values()) {
        expect(value).toBe(0);
      }
    });

    it('returns empty transfers when everyone is already settled', () => {
      const result = minimizeCashFlow([
        { userId: 'u1', netMinor: 0 },
        { userId: 'u2', netMinor: 0 },
      ]);
      expect(result.transfers).toEqual([]);
    });
  });
});
