// Switch pieces on a sales invoice (owner, 2026-11-29): the pure rules of the screen. The backend decides which pieces may take a piece's place and prices
// the invoice again when the workmanship differs; these rules only build what is sent and say what changes.

/** A piece that may take the place of one on the invoice (GET /sales-invoices/:id/switch-choices). */
export type SwitchChoice = { pieceCode: string; itemName: string; brandName: string | null; makingChargePerGram: number; sameWorkmanship: boolean };

export type Picked = Record<string, SwitchChoice>;   // by the code of the piece on the invoice

export const switchesOf = (picked: Picked): { fromPieceCode: string; toPieceCode: string }[] =>
  Object.entries(picked).map(([fromPieceCode, choice]) => ({ fromPieceCode, toPieceCode: choice.pieceCode }));

/** The price changes when any new piece has another workmanship. */
export const changesPrice = (picked: Picked): boolean => Object.values(picked).some((choice) => !choice.sameWorkmanship);

/** The codes of the invoice with the picked pieces in place, in the invoice's order. */
export const codesAfter = (lines: readonly { pieceCode: string }[], picked: Picked): string[] => lines.map((line) => picked[line.pieceCode]?.pieceCode ?? line.pieceCode);

/** A piece may be picked for one line only: the choices of a line less what the other lines took. */
export const freeChoices = (choices: readonly SwitchChoice[], picked: Picked, line: string): SwitchChoice[] => {
  const taken = new Set(Object.entries(picked).filter(([from]) => from !== line).map(([, choice]) => choice.pieceCode));
  return choices.filter((choice) => !taken.has(choice.pieceCode));
};

/** What the customer pays more (above zero) or is given back (below zero), in piastres. */
export const differenceOf = (oldTotal: number, newTotal: number): number => newTotal - oldTotal;
