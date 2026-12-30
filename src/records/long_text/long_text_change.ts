// changesets is bundled into all builds, see webpack.config.js
// eslint-disable-next-line import/no-extraneous-dependencies
import { Changeset } from 'changesets';
import { diff_match_patch as DiffMatchPatch } from 'diff_match_patch';
import transform from './transform';

const diffEngine = new DiffMatchPatch();

export default class LongTextChange {
  public changeset;

  public changeId: string;

  constructor(changeset, changeId?: string) {
    this.changeset = changeset;
    this.changeId = changeId ?? 'uncommitted';
  }

  public static fromString(change: string): LongTextChange {
    return new LongTextChange(Changeset.unpack(change));
  }

  public static fromDiff(a: string, b: string): LongTextChange {
    return new LongTextChange(Changeset.fromDiff(diffEngine.diff_main(a, b)));
  }

  public apply(value: string): string {
    return this.changeset.apply(value);
  }

  public toString(): string {
    if (typeof this.changeset === 'string') {
      return this.changeset;
    }

    // Changeset.unpack rejects a changeset without operations, which is the
    // result when two clients delete the whole text at the same time.
    return this.changeset.length ? this.changeset.pack() : '=0||';
  }

  public transformAgainst(change: LongTextChange | null, side?) : LongTextChange {
    if (!change) {
      return this;
    }

    return new LongTextChange(transform(this.changeset, change.changeset, side));
  }

  // Transforms against changes which follow each other. They must not be merged
  // into one first: that loses where a deletion was relative to an insertion, so
  // the result can differ from the one of a client which receives them one by one.
  public transformAgainstAll(changes: LongTextChange[], side?) : LongTextChange {
    return changes.reduce<LongTextChange>(
      (result, change) => result.transformAgainst(change, side),
      this,
    );
  }

  public merge(otherChange: LongTextChange) : LongTextChange {
    return new LongTextChange(this.changeset.merge(otherChange.changeset));
  }

  public toJSON() {
    return {
      changeset: this.toString(),
      changeId: this.changeId,
    };
  }
}
