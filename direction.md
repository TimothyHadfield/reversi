# Direction (Tim's words rule over everything else here)

## Tim's words (verbatim, 2026-12-15)
- "I have a huge amount of usage left and only 3 hours to use it. What Ideas do you think we should do with it on either existing projects or new ones. quickly."
- "I already have another agent working on the Board and card games AI right now so I don't want to do anything related to that right now."
- "I think expanding our work on board and card games (just nothing with catan, ticket to ride, or skull king) would be cool. Things like expanding our game catelog and also having like score calculators for in-person games of various sorts that just help and aren't used as the game themselves might be good."
- The ask for this site: "expanding our game catelog".
- About his game computers, earlier: "I eventually want to make them all basically perfect".

Tim did not pick this game. The manager picked it (2026-12-15): a classic two-player board game with strong, well-studied computers and an endgame that can be solved exactly in the browser.

## What this site is
Reversi (the traditional public-domain game) on 8×8 and 6×6: two players on one screen, or against computers whose strength is measured. While you play it can show the top computer's number for every legal move, and near the end the exact final disc difference for every move.

## Prior art (5 lines)
- Strong Reversi programs are old news: Logistello beat the world champion 6–0 in 1997; Edax and others are open source and far beyond any human.
- 8×8 was reported weakly solved as a draw in 2023 (Takizawa, "Othello is Solved", arXiv:2310.19387). 6×6 was solved in 1993 (Feinstein): the second player wins 16–20.
- Borrowed as ideas only: bitboards, alpha-beta with move ordering, mobility / corner / stability evaluation, exact endgame search with parity and fastest-first ordering.
- Most Reversi pages give a computer with a vague level name. This one measures its levels against each other and shows the numbers, and marks each shown number as exact or an estimate.
- Not copied: any commercial product's name, board art, wording or look. Only the name "Reversi" is used. Board and discs are drawn here in the house style.

## Scope decisions made without Tim (flagged in progress.md)
- Level names, the board colour, and that the numbers are on by default (off in challenge games).
