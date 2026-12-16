// Written by tests/arena.mjs. Do not edit by hand.
export const STRENGTH = {
  "measured": "2026-12-15",
  "seed": 1,
  "opening": "random 4 moves, each opening played twice with colours swapped",
  "board": 8,
  "budgets": {
    "topNodes": 400000,
    "exactCap": 8000000
  },
  "pairs": {
    "top>hard": {
      "w": 20,
      "d": 0,
      "l": 0,
      "n": 20,
      "discs": 39
    },
    "top>medium": {
      "w": 20,
      "d": 0,
      "l": 0,
      "n": 20,
      "discs": 51.1
    },
    "top>easy": {
      "w": 20,
      "d": 0,
      "l": 0,
      "n": 20,
      "discs": 61.5
    },
    "hard>medium": {
      "w": 98,
      "d": 0,
      "l": 2,
      "n": 100,
      "discs": 33.6
    },
    "hard>easy": {
      "w": 100,
      "d": 0,
      "l": 0,
      "n": 100,
      "discs": 51.4
    },
    "medium>easy": {
      "w": 99,
      "d": 0,
      "l": 1,
      "n": 100,
      "discs": 43
    }
  },
  "ratings": {
    "easy": 518,
    "medium": 1200,
    "hard": 1783,
    "top": 2226
  },
  "exact": {
    "6": {
      "n": 16,
      "worstMs": 1837,
      "avgMs": 524,
      "positions": 24,
      "proven": 24,
      "from": "Expert v Hard games"
    },
    "8": {
      "n": 15,
      "worstMs": 1165,
      "avgMs": 421,
      "positions": 24,
      "proven": 24,
      "from": "Expert v Hard games"
    }
  },
  "topMoveMs": {
    "avg": 295,
    "worst": 3090,
    "moves": 1820
  },
  "nps": 512274,
  "machine": "one laptop core, node v24.18.0",
  "seconds": 648
};
