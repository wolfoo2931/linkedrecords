// changesets is bundled into all builds, see webpack.config.js
// eslint-disable-next-line import/no-extraneous-dependencies
import { Changeset } from 'changesets';

type Piece = { type: 'retain' | 'insert' | 'delete', length: number, text: string };

function toPieces(changeset): Piece[] {
  let insertPos = 0;
  let deletePos = 0;

  return changeset.map((op): Piece => {
    if (!op.input) {
      insertPos += op.length;
      return { type: 'insert', length: op.length, text: changeset.addendum.slice(insertPos - op.length, insertPos) };
    }

    if (!op.output) {
      deletePos += op.length;
      return { type: 'delete', length: op.length, text: changeset.removendum.slice(deletePos - op.length, deletePos) };
    }

    return { type: 'retain', length: op.length, text: '' };
  }).filter((piece: Piece) => piece.length > 0);
}

function fromPieces(pieces: Piece[]) {
  const builder = Changeset.create();

  pieces.forEach(({ type, length, text }) => {
    if (type === 'insert') {
      builder.insert(text);
    } else if (type === 'delete') {
      builder.skip(text);
    } else {
      builder.retain(length);
    }
  });

  return builder.end();
}

// Rewrites a changeset so that it can be applied after another changeset which
// is based on the same text. If both insert at the same position, the text of
// the changeset goes first if `left` is true, otherwise the text of the other
// one. So this holds for all a and b which are based on the same text:
//
//   a, then transform(b, a, false) === b, then transform(a, b, true)
//
// This is used instead of Changeset.transformAgainst, which skips input
// characters when it resolves such a tie with `left` set to true.
export default function transform(changeset, other, left: boolean = false) {
  if (changeset.inputLength !== other.inputLength) {
    throw new Error(`Can't transform changesets with differing inputLength: ${changeset.inputLength} and ${other.inputLength}`);
  }

  const mine = toPieces(changeset);
  const theirs = toPieces(other);
  const result: Piece[] = [];

  const push = (piece: Piece) => {
    const last = result[result.length - 1];

    if (last?.type === piece.type) {
      last.length += piece.length;
      last.text += piece.text;
    } else {
      result.push({ ...piece });
    }
  };

  let i = 0;
  let j = 0;

  while (i < mine.length || j < theirs.length) {
    const a = mine[i];
    const b = theirs[j];

    if (a?.type === 'insert' && (left || b?.type !== 'insert')) {
      push(a);
      i += 1;
    } else if (b?.type === 'insert') {
      push({ type: 'retain', length: b.length, text: '' });
      j += 1;
    } else {
      // Neither is an insert and the input lengths are equal, so both exist here.
      const length = Math.min(a!.length, b!.length);

      // What the other changeset deleted is gone already
      if (b!.type === 'retain') {
        push({ type: a!.type, length, text: a!.text.slice(0, length) });
      }

      a!.length -= length;
      a!.text = a!.text.slice(length);
      b!.length -= length;

      if (!a!.length) i += 1;
      if (!b!.length) j += 1;
    }
  }

  return fromPieces(result);
}
