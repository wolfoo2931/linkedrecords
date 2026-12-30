import { expect } from 'chai';
import LongTextChange from '../src/records/long_text/long_text_change';
import ChangeBuffer from '../src/records/long_text/client/buffer';

const diff = LongTextChange.fromDiff;

function createRandom(initialSeed: number) {
  let seed = initialSeed;

  return (max: number) => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return Math.floor((seed / 4294967296) * max);
  };
}

function randomEdit(text: string, random: (max: number) => number): string {
  const from = random(text.length + 1);
  const to = Math.min(text.length, from + random(4));

  return text.slice(0, from) + ['X', 'YZ', ''][random(3)] + text.slice(to);
}

// Mirrors how the client record uses the ChangeBuffer, without the network.
class Client {
  buffer = new ChangeBuffer();

  inbox: { sender: Client, change: string }[] = [];

  version = 0;

  constructor(public value: string, public send: (change: string, version: number) => void) {}

  edit(newValue: string) {
    const change = diff(this.value, newValue);
    this.value = newValue;

    if (this.buffer.inFlightOp) {
      this.buffer.add(change);
    } else {
      this.transmit(change);
    }
  }

  receive() {
    const { sender, change } = this.inbox.shift()!;
    this.version += 1;

    if (sender !== this) {
      this.value = this.buffer
        .transformAgainst(LongTextChange.fromString(change))
        .apply(this.value);
      return;
    }

    const buffered = this.buffer.getValue();
    this.buffer.clear();

    if (buffered) {
      this.transmit(buffered);
    }
  }

  private transmit(change: LongTextChange) {
    this.buffer.init(change);
    this.send(change.toString(), this.version);
  }
}

function simulate(seed: number, edits: number) {
  const random = createRandom(seed * 7919 + 1);
  const start = 'abcdefghij'.slice(0, random(11));
  const history: LongTextChange[] = [];
  const requests: { sender: Client, change: string, version: number }[] = [];
  const clients: Client[] = [];
  let serverValue = start;

  for (let i = 0; i < 3; i += 1) {
    const client = new Client(start, (change, version) => {
      requests.push({ sender: client, change, version });
    });
    clients.push(client);
  }

  const serve = () => {
    const { sender, change, version } = requests.shift()!;
    const stored = LongTextChange.fromString(change)
      .transformAgainstAll(history.slice(version), false)
      .toString();

    serverValue = LongTextChange.fromString(stored).apply(serverValue);
    history.push(LongTextChange.fromString(stored));
    clients.forEach((client) => client.inbox.push({ sender, change: stored }));
  };

  for (let done = 0; done < edits;) {
    const action = random(10);
    const client = clients[random(3)]!;

    if (action < 4) {
      const newValue = randomEdit(client.value, random);
      if (newValue !== client.value) client.edit(newValue);
      done += 1;
    } else if (action < 7) {
      if (requests.length) serve();
    } else if (client.inbox.length) {
      client.receive();
    }
  }

  while (requests.length || clients.some((client) => client.inbox.length)) {
    if (requests.length) serve();
    clients.filter((client) => client.inbox.length).forEach((client) => client.receive());
  }

  return { serverValue, clientValues: clients.map((client) => client.value) };
}

describe('LongTextChange', () => {
  it('keeps a deletion which follows an insertion at the same position', () => {
    const mine = diff('abc', 'YZabc');
    const other = diff('abc', 'Xab');

    expect(mine.transformAgainst(other, true).apply('Xab')).to.equal('YZXab');
    expect(mine.transformAgainst(other, false).apply('Xab')).to.equal('XYZab');
  });

  it('gives the same text on the server and on a client which receives the changes one by one', () => {
    const base = 'abcdefghij';
    const a = diff(base, 'abcdfghij');
    const b = diff(base, 'abYZefghij').transformAgainst(a, false);
    const c = diff(base, 'abcdXefghij');

    const serverText = c.transformAgainstAll([a, b], false).apply(b.apply(a.apply(base)));

    const buffer = new ChangeBuffer();
    buffer.init(c);
    const clientText = [a, b].reduce(
      (text, change) => buffer.transformAgainst(change).apply(text),
      c.apply(base),
    );

    expect(serverText).to.equal('abYZXfghij');
    expect(clientText).to.equal(serverText);
  });

  it('can serialize the result when both changes delete the whole text', () => {
    const change = diff('abc', '').transformAgainst(diff('abc', ''), false);

    expect(LongTextChange.fromString(change.toString()).apply('')).to.equal('');
  });

  it('converges for random overlapping edits', () => {
    [3, 6, 20].forEach((edits) => {
      for (let seed = 0; seed < 1000; seed += 1) {
        const { serverValue, clientValues } = simulate(seed, edits);

        expect(clientValues, `seed ${seed}, ${edits} edits`)
          .to.deep.equal([serverValue, serverValue, serverValue]);
      }
    });
  });
});
