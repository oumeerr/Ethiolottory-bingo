const createRNG = (seed: number) => {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const generateCard = (id: number): number[][] => {
  const rng = createRNG(id + 13371337);
  const card: number[][] = Array(5)
    .fill(0)
    .map(() => Array(5).fill(0));

  for (let col = 0; col < 5; col++) {
    const min = col * 15 + 1;
    const pool = Array.from({ length: 15 }, (_, i) => min + i);

    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    for (let row = 0; row < 5; row++) {
      if (col === 2 && row === 2) {
        card[row][col] = 0;
        continue;
      }
      card[row][col] = pool[row];
    }
  }
  return card;
};

export const generateMiniCard = (id: number): number[][] => {
  const rng = createRNG(id + 777777);
  const pool = Array.from({ length: 30 }, (_, i) => i + 1);

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const card: number[][] = Array(3)
    .fill(0)
    .map(() => Array(3).fill(0));
  let idx = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      if (row === 1 && col === 1) {
        card[row][col] = 0;
        continue;
      }
      card[row][col] = pool[idx++];
    }
  }
  return card;
};

export const shuffleList = <T>(items: T[]): T[] => {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

export const getCardWinningLines = (
  cardId: number,
  mode: "classic" | "mini",
): number[][] => {
  const grid = mode === "mini" ? generateMiniCard(cardId) : generateCard(cardId);
  const size = mode === "mini" ? 3 : 5;
  const lines: number[][] = [];

  for (let r = 0; r < size; r++) {
    lines.push(grid[r].filter((n) => n > 0));
  }

  for (let c = 0; c < size; c++) {
    const colVals: number[] = [];
    for (let r = 0; r < size; r++) {
      if (grid[r][c] > 0) colVals.push(grid[r][c]);
    }
    lines.push(colVals);
  }

  const d1: number[] = [];
  const d2: number[] = [];
  for (let i = 0; i < size; i++) {
    if (grid[i][i] > 0) d1.push(grid[i][i]);
    if (grid[i][size - 1 - i] > 0) d2.push(grid[i][size - 1 - i]);
  }
  lines.push(d1, d2);

  if (mode === "classic") {
    const corners = [
      grid[0][0],
      grid[0][4],
      grid[4][0],
      grid[4][4],
    ].filter((n) => n > 0);
    lines.push(corners);
  }

  return lines.filter((line) => line.length > 0);
};

const computeBlockingSet = (
  linesToBlock: number[][],
  forbiddenNumbers: Set<number>,
): { blockers: Set<number>; unblockedCount: number } => {
  let remaining: number[][] = [];
  let unblockedCount = 0;

  for (const line of linesToBlock) {
    const available = line.filter((n) => !forbiddenNumbers.has(n));
    if (available.length === 0) {
      unblockedCount += 1;
    } else {
      remaining.push(available);
    }
  }

  const blockers = new Set<number>();
  while (remaining.length > 0) {
    const freq = new Map<number, number>();
    for (const line of remaining) {
      for (const n of line) {
        freq.set(n, (freq.get(n) || 0) + 1);
      }
    }

    let bestNum = remaining[0][0];
    let bestCount = -1;
    for (const [num, count] of freq.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestNum = num;
      }
    }

    blockers.add(bestNum);
    remaining = remaining.filter((line) => !line.includes(bestNum));
  }

  return { blockers, unblockedCount };
};

export interface ManagedDrawResult {
  drawOrder: number[];
  maxDrawCount: number;
  hasAdmin: boolean;
}

/**
 * Generates a Bingo draw sequence where:
 * - If an authorized admin card is present, a winning line on the admin card is
 *   drawn within the opening balls while non-admin winning lines are blocked to the end.
 * - If only non-admin cards are present, at least one required number from every
 *   non-admin winning line is withheld beyond maxDrawCount so non-admin cards cannot win.
 */
export const buildManagedDrawOrder = (
  mode: "classic" | "mini",
  adminCardIds: number[],
  nonAdminCardIds: number[],
): ManagedDrawResult => {
  const poolSize = mode === "mini" ? 30 : 75;
  const allNumbers = Array.from({ length: poolSize }, (_, i) => i + 1);

  const uniqueAdminCards = Array.from(new Set(adminCardIds));
  const uniqueNonAdminCards = Array.from(new Set(nonAdminCardIds));

  const nonAdminLines = uniqueNonAdminCards.flatMap((id) =>
    getCardWinningLines(id, mode),
  );

  if (uniqueAdminCards.length > 0) {
    const adminLines = shuffleList(
      uniqueAdminCards.flatMap((id) => getCardWinningLines(id, mode)),
    );

    let chosenAdminLine: number[] = adminLines[0] || [];
    let bestBlockers = new Set<number>();
    let bestUnblocked = Number.POSITIVE_INFINITY;
    let bestBlockerCount = Number.POSITIVE_INFINITY;

    for (const candidate of adminLines) {
      const candidateSet = new Set(candidate);
      const { blockers, unblockedCount } = computeBlockingSet(
        nonAdminLines,
        candidateSet,
      );
      if (
        unblockedCount < bestUnblocked ||
        (unblockedCount === bestUnblocked && blockers.size < bestBlockerCount)
      ) {
        chosenAdminLine = candidate;
        bestBlockers = blockers;
        bestUnblocked = unblockedCount;
        bestBlockerCount = blockers.size;
        if (unblockedCount === 0 && blockers.size <= 15) {
          break;
        }
      }
    }

    const chosenSet = new Set(chosenAdminLine);
    const neutralNumbers = shuffleList(
      allNumbers.filter((n) => !chosenSet.has(n) && !bestBlockers.has(n)),
    );
    const openingDecoyCount = Math.min(2, neutralNumbers.length);
    const openingDecoys = neutralNumbers.slice(0, openingDecoyCount);
    const remainingNeutral = neutralNumbers.slice(openingDecoyCount);
    const openingBatch = shuffleList([...chosenAdminLine, ...openingDecoys]);
    const blockerTail = shuffleList(Array.from(bestBlockers));

    const drawOrder = [...openingBatch, ...remainingNeutral, ...blockerTail];
    return {
      drawOrder,
      maxDrawCount: Math.max(
        openingBatch.length,
        openingBatch.length + remainingNeutral.length,
      ),
      hasAdmin: true,
    };
  }

  if (uniqueNonAdminCards.length > 0) {
    const { blockers } = computeBlockingSet(nonAdminLines, new Set());
    const neutralNumbers = shuffleList(allNumbers.filter((n) => !blockers.has(n)));
    const blockerTail = shuffleList(Array.from(blockers));
    const drawOrder = [...neutralNumbers, ...blockerTail];
    const maxDrawCount =
      neutralNumbers.length > 0
        ? neutralNumbers.length
        : Math.max(1, Math.floor(poolSize * 0.4));

    return {
      drawOrder,
      maxDrawCount,
      hasAdmin: false,
    };
  }

  const shuffled = shuffleList(allNumbers);
  return {
    drawOrder: shuffled,
    maxDrawCount: shuffled.length,
    hasAdmin: false,
  };
};
