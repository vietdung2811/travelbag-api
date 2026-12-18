import { ApiError } from '../../common/errors/api-error';
import { ExpenseSplitType } from '../../shared/enums/expense-split-type.enum';

export type SplitInputItem = {
  userId: string;
  amountMinor?: number;
  share?: number;
};

export type ComputedSplit = {
  userId: string;
  amountMinor: number;
  share: number | null;
};

export type ExpenseLedgerEntry = {
  paidBy: string;
  amountMinor: number;
  splits: Array<{ userId: string; amountMinor: number }>;
};

export type SettlementLedgerEntry = {
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
};

export type MemberBalanceSummary = {
  userId: string;
  paidMinor: number;
  owedMinor: number;
  settledOutMinor: number;
  settledInMinor: number;
  netMinor: number;
};

export type SuggestedTransfer = {
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
};

export type CashFlowResult = {
  algorithm: 'dp-bitmask' | 'greedy';
  transfers: SuggestedTransfer[];
};

export const DP_BITMASK_MAX_PARTICIPANTS = 15;

const compareStrings = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

export const assertPositiveSafeInt = (
  value: number,
  code = 'INVALID_AMOUNT',
  message = 'Amount must be a positive integer.',
): void => {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new ApiError(400, code, message);
  }
};

export const computeSplits = (
  amountMinor: number,
  splitType: ExpenseSplitType,
  rawSplits: SplitInputItem[],
): ComputedSplit[] => {
  assertPositiveSafeInt(amountMinor);

  if (rawSplits.length === 0) {
    throw new ApiError(
      400,
      'EXPENSE_SPLITS_REQUIRED',
      'At least one participant is required in splits.',
    );
  }

  const seen = new Set<string>();
  for (const entry of rawSplits) {
    if (seen.has(entry.userId)) {
      throw new ApiError(
        400,
        'DUPLICATE_SPLIT_PARTICIPANT',
        'Each participant can appear only once in splits.',
      );
    }
    seen.add(entry.userId);
  }

  if (splitType === ExpenseSplitType.Equal) {
    const sorted = [...rawSplits].sort((a, b) =>
      compareStrings(a.userId, b.userId),
    );
    const count = sorted.length;
    const base = Math.floor(amountMinor / count);
    const remainder = amountMinor % count;

    return sorted.map((entry, index) => ({
      userId: entry.userId,
      amountMinor: base + (index < remainder ? 1 : 0),
      share: null,
    }));
  }

  if (splitType === ExpenseSplitType.Exact) {
    let sum = 0;
    const computed: ComputedSplit[] = rawSplits.map((entry) => {
      if (
        entry.amountMinor === undefined ||
        !Number.isSafeInteger(entry.amountMinor) ||
        entry.amountMinor < 0
      ) {
        throw new ApiError(
          400,
          'INVALID_SPLIT_AMOUNT',
          'Exact split amounts must be non-negative integers.',
        );
      }
      sum += entry.amountMinor;
      return {
        userId: entry.userId,
        amountMinor: entry.amountMinor,
        share: null,
      };
    });

    if (sum !== amountMinor) {
      throw new ApiError(
        400,
        'EXPENSE_SPLIT_MISMATCH',
        'Exact split amounts must sum to the total expense amount.',
      );
    }

    return computed.sort((a, b) => compareStrings(a.userId, b.userId));
  }

  let totalShares = 0n;
  const parsed = rawSplits.map((entry) => {
    if (
      entry.share === undefined ||
      !Number.isSafeInteger(entry.share) ||
      entry.share <= 0
    ) {
      throw new ApiError(
        400,
        'INVALID_SPLIT_SHARE',
        'Shares must be positive integers.',
      );
    }
    totalShares += BigInt(entry.share);
    return { userId: entry.userId, share: entry.share };
  });

  const totalBig = BigInt(amountMinor);
  let distributed = 0;

  const provisional = parsed.map((entry) => {
    const numerator = totalBig * BigInt(entry.share);
    const floorVal = Number(numerator / totalShares);
    const remainder = numerator % totalShares;
    distributed += floorVal;
    return {
      userId: entry.userId,
      share: entry.share,
      amountMinor: floorVal,
      remainder,
    };
  });

  const leftover = amountMinor - distributed;
  const byRemainder = [...provisional].sort((a, b) => {
    if (a.remainder !== b.remainder) {
      return b.remainder > a.remainder ? 1 : -1;
    }
    return compareStrings(a.userId, b.userId);
  });

  for (let index = 0; index < leftover; index += 1) {
    byRemainder[index].amountMinor += 1;
  }

  return provisional
    .map((entry) => ({
      userId: entry.userId,
      amountMinor: entry.amountMinor,
      share: entry.share,
    }))
    .sort((a, b) => compareStrings(a.userId, b.userId));
};

export const computeNetBalances = (
  memberIds: string[],
  expenses: ExpenseLedgerEntry[],
  settlements: SettlementLedgerEntry[],
): MemberBalanceSummary[] => {
  const map = new Map<string, MemberBalanceSummary>();

  const ensure = (userId: string): MemberBalanceSummary => {
    let entry = map.get(userId);
    if (!entry) {
      entry = {
        userId,
        paidMinor: 0,
        owedMinor: 0,
        settledOutMinor: 0,
        settledInMinor: 0,
        netMinor: 0,
      };
      map.set(userId, entry);
    }
    return entry;
  };

  for (const memberId of memberIds) {
    ensure(memberId);
  }

  for (const expense of expenses) {
    const payer = ensure(expense.paidBy);
    payer.paidMinor += expense.amountMinor;
    payer.netMinor += expense.amountMinor;

    for (const split of expense.splits) {
      const debtor = ensure(split.userId);
      debtor.owedMinor += split.amountMinor;
      debtor.netMinor -= split.amountMinor;
    }
  }

  for (const settlement of settlements) {
    const sender = ensure(settlement.fromUserId);
    sender.settledOutMinor += settlement.amountMinor;
    sender.netMinor += settlement.amountMinor;

    const receiver = ensure(settlement.toUserId);
    receiver.settledInMinor += settlement.amountMinor;
    receiver.netMinor -= settlement.amountMinor;
  }

  return [...map.values()].sort((a, b) => compareStrings(a.userId, b.userId));
};

const settleGroupGreedy = (
  entries: Array<{ userId: string; netMinor: number }>,
): SuggestedTransfer[] => {
  const debtors = entries
    .filter((entry) => entry.netMinor < 0)
    .map((entry) => ({ userId: entry.userId, amount: -entry.netMinor }));
  const creditors = entries
    .filter((entry) => entry.netMinor > 0)
    .map((entry) => ({ userId: entry.userId, amount: entry.netMinor }));

  const transfers: SuggestedTransfer[] = [];

  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort(
      (a, b) => b.amount - a.amount || compareStrings(a.userId, b.userId),
    );
    creditors.sort(
      (a, b) => b.amount - a.amount || compareStrings(a.userId, b.userId),
    );

    const debtor = debtors[0];
    const creditor = creditors[0];
    const settled = Math.min(debtor.amount, creditor.amount);

    if (settled > 0) {
      transfers.push({
        fromUserId: debtor.userId,
        toUserId: creditor.userId,
        amountMinor: settled,
      });
    }

    debtor.amount -= settled;
    creditor.amount -= settled;

    if (debtor.amount === 0) {
      debtors.shift();
    }
    if (creditor.amount === 0) {
      creditors.shift();
    }
  }

  return transfers;
};

export const minimizeCashFlow = (
  balances: Array<{ userId: string; netMinor: number }>,
): CashFlowResult => {
  const active = balances
    .filter((entry) => entry.netMinor !== 0)
    .sort((a, b) => compareStrings(a.userId, b.userId));

  const k = active.length;
  if (k === 0) {
    return { algorithm: 'dp-bitmask', transfers: [] };
  }

  const totalNet = active.reduce((acc, entry) => acc + entry.netMinor, 0);
  if (totalNet !== 0) {
    throw new ApiError(
      500,
      'LEDGER_IMBALANCE',
      'Trip ledger net balances do not sum to zero.',
    );
  }

  if (k > DP_BITMASK_MAX_PARTICIPANTS) {
    const transfers = settleGroupGreedy(active).sort(
      (a, b) =>
        compareStrings(a.fromUserId, b.fromUserId) ||
        compareStrings(a.toUserId, b.toUserId),
    );
    return { algorithm: 'greedy', transfers };
  }

  const totalMasks = 1 << k;
  const subsetSum = new Float64Array(totalMasks);
  const dp = new Int8Array(totalMasks);
  const parentBit = new Int8Array(totalMasks);

  for (let mask = 1; mask < totalMasks; mask += 1) {
    const lsb = mask & -mask;
    const bit = Math.clz32(lsb) ^ 31;
    const prev = mask ^ lsb;
    subsetSum[mask] = subsetSum[prev] + active[bit].netMinor;

    let bestPrev = -1;
    let bestBit = 0;

    let remaining = mask;
    while (remaining > 0) {
      const nextLsb = remaining & -remaining;
      const idx = Math.clz32(nextLsb) ^ 31;
      const candidate = dp[mask ^ nextLsb];
      if (candidate > bestPrev) {
        bestPrev = candidate;
        bestBit = idx;
      }
      remaining ^= nextLsb;
    }

    dp[mask] = bestPrev + (subsetSum[mask] === 0 ? 1 : 0);
    parentBit[mask] = bestBit;
  }

  const subsets: Array<Array<{ userId: string; netMinor: number }>> = [];
  let currentGroup: Array<{ userId: string; netMinor: number }> = [];
  let cursor = totalMasks - 1;

  while (cursor > 0) {
    const idx = parentBit[cursor];
    currentGroup.push(active[idx]);
    cursor ^= 1 << idx;

    if (subsetSum[cursor] === 0) {
      subsets.push(currentGroup);
      currentGroup = [];
    }
  }

  const transfers = subsets
    .flatMap((group) => settleGroupGreedy(group))
    .sort(
      (a, b) =>
        compareStrings(a.fromUserId, b.fromUserId) ||
        compareStrings(a.toUserId, b.toUserId),
    );

  return { algorithm: 'dp-bitmask', transfers };
};
