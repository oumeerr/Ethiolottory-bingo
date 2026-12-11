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

/**
 * Cryptographically secure uniform random integer in [0, maxExclusive).
 * Uses rejection sampling on globalThis.crypto.getRandomValues (supported in
 * Node.js 19+ and all modern browsers) to eliminate modulo bias.
 */
export const secureRandomInt = (maxExclusive: number): number => {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error(`Invalid maxExclusive: ${maxExclusive}`);
  }
  if (maxExclusive === 1) return 0;

  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error("Cryptographically secure RNG (crypto.getRandomValues) is unavailable");
  }

  const range = 0x1_0000_0000; // 2^32
  const limit = range - (range % maxExclusive);
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    cryptoObj.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);

  return value % maxExclusive;
};

export const shuffleList = <T>(items: T[]): T[] => {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

export const pickRandomItem = <T>(items: T[]): T | null => {
  if (items.length === 0) return null;
  if (items.length === 1) return items[0];
  return items[secureRandomInt(items.length)];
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

/**
 * Generates a 100% unbiased, cryptographically secure random draw sequence
 * of all numbers in the Bingo pool (1..75 for classic, 1..30 for mini).
 * Every card and every player (regular or admin) faces the exact same draw.
 */
export const buildFairDrawOrder = (mode: "classic" | "mini"): number[] => {
  const poolSize = mode === "mini" ? 30 : 75;
  const allNumbers = Array.from({ length: poolSize }, (_, i) => i + 1);
  return shuffleList(allNumbers);
};

export const doesCardWinWithNumbers = (
  cardId: number,
  mode: "classic" | "mini",
  calledNumbers: Iterable<number>,
): { won: boolean; winningLine: number[] } => {
  const calledSet = calledNumbers instanceof Set ? calledNumbers : new Set(calledNumbers);
  const lines = getCardWinningLines(cardId, mode);
  for (const line of lines) {
    if (line.length > 0 && line.every((n) => calledSet.has(n))) {
      return { won: true, winningLine: line };
    }
  }
  return { won: false, winningLine: [] };
};

export const findCompletedCardsFromDrawn = (
  cardIds: number[],
  mode: "classic" | "mini",
  drawnNumbers: Iterable<number>,
): Array<{ cardId: number; winningLine: number[] }> => {
  const calledSet = drawnNumbers instanceof Set ? drawnNumbers : new Set(drawnNumbers);
  const uniqueCards = Array.from(new Set(cardIds.filter((id) => Number.isInteger(id) && id > 0)));
  const matches: Array<{ cardId: number; winningLine: number[] }> = [];

  for (const cardId of uniqueCards) {
    const check = doesCardWinWithNumbers(cardId, mode, calledSet);
    if (check.won) {
      matches.push({ cardId, winningLine: check.winningLine });
    }
  }

  return matches;
};

export interface FirstWinEvaluation {
  firstWinIndex: number;
  winningCardIds: number[];
  winningLinesByCard: Record<number, number[]>;
}

/**
 * Finds the earliest draw index at which at least one actively staked card
 * completes a valid Bingo winning pattern.
 * - If stakedCardIds is empty, returns firstWinIndex = -1 (no stakes = no winner).
 * - Because drawOrder contains the complete pool (75 or 30), any non-empty
 *   stakedCardIds is guaranteed to produce a valid winner before the sequence ends.
 */
export const findFirstWinningDrawIndex = (
  stakedCardIds: number[],
  mode: "classic" | "mini",
  drawOrder: number[],
): FirstWinEvaluation => {
  const uniqueStaked = Array.from(
    new Set(stakedCardIds.filter((id) => Number.isInteger(id) && id > 0)),
  );
  if (uniqueStaked.length === 0 || drawOrder.length === 0) {
    return { firstWinIndex: -1, winningCardIds: [], winningLinesByCard: {} };
  }

  const linesByCard = new Map<number, number[][]>();
  for (const cardId of uniqueStaked) {
    linesByCard.set(cardId, getCardWinningLines(cardId, mode));
  }

  const calledSet = new Set<number>();
  for (let i = 0; i < drawOrder.length; i++) {
    calledSet.add(drawOrder[i]);
    const winningCardIds: number[] = [];
    const winningLinesByCard: Record<number, number[]> = {};

    for (const cardId of uniqueStaked) {
      const lines = linesByCard.get(cardId) || [];
      for (const line of lines) {
        if (line.length > 0 && line.every((n) => calledSet.has(n))) {
          winningCardIds.push(cardId);
          winningLinesByCard[cardId] = line;
          break;
        }
      }
    }

    if (winningCardIds.length > 0) {
      return {
        firstWinIndex: i,
        winningCardIds,
        winningLinesByCard,
      };
    }
  }

  return { firstWinIndex: -1, winningCardIds: [], winningLinesByCard: {} };
};

