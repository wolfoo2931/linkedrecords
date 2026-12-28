// changesets is bundled into all builds, see webpack.config.js
// eslint-disable-next-line import/no-extraneous-dependencies
import { Changeset } from 'changesets';
import { diff_match_patch as DiffMatchPatch } from 'diff_match_patch';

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
    return typeof this.changeset === 'string'
      ? this.changeset
      : this.changeset.pack();
  }

  public transformAgainst(change: LongTextChange | null, side?) : LongTextChange {
    if (!change) {
      return this;
    }

    return new LongTextChange(this.changeset.transformAgainst(change.changeset, side));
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
