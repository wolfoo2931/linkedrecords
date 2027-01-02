/* eslint-disable max-len */
/* eslint-disable @typescript-eslint/no-unused-expressions */

import { expect, assert } from 'chai';
import { uuidv7 as uuid } from 'uuidv7';
import {
  createClient, cleanupClients, truncateDB, waitFor,
} from '../helpers';
import LongTextChange from '../../src/records/long_text/long_text_change';
import LongTextRecord from '../../src/records/long_text/client';

type LongTextAttribute = LongTextRecord;

async function applyChangesOnAttribute(attribute: LongTextAttribute, changes: LongTextChange[]) {
  changes.forEach(async (change: LongTextChange) => {
    await attribute.change(change);
  });
}

// set() replaces the whole text, including changes of other clients which have
// arrived already. So the new value has to be based on the current one, otherwise
// the result depends on how fast the changes of the other client arrive.
async function appendWithSet(attribute: LongTextAttribute, characters: string[]) {
  for (let i = 0; i < characters.length; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const value = await attribute.getValue();
    // eslint-disable-next-line no-await-in-loop
    await attribute.set(value!.replace('</p>', `${characters[i]}</p>`));
  }
}

describe('Long Text Attributes', () => {
  beforeEach(truncateDB);
  afterEach(cleanupClients);

  describe('attribute.create()', () => {
    it('creates an attribute which can be retrieved by an other client', async () => {
      const [clientA] = await createClient();
      const [clientB] = await createClient();

      const content = `<p>${uuid()}</p>`;
      const attribute = await clientA.Record.create('longText', content);

      expect(attribute.id).to.match(/^l-.{8}-.{4}-.{4}-.{4}-.{12}$/);

      if (!attribute.id) throw Error('Attribute should have an id. Something went wrong when creating it!');

      const attributeFromDB = await clientB.Record.find(attribute.id);
      expect(attributeFromDB!.id).to.be.equal(attribute.id);

      const data = await attributeFromDB!.get();
      expect(data!.value).to.be.equal(content);
    });
  });

  describe('attribute.set()', () => {
    it('makes sure the value converges on all clients', async () => {
      const [clientA] = await createClient();
      const [clientB] = await createClient();

      const attributeClientA = await clientA.Record.create('longText', '<p>text</p>') as LongTextAttribute;

      if (!attributeClientA.id) throw Error('Attribute should have an id. Something went wrong when creating it!');

      const attributeClientB = await clientB.Record.find(attributeClientA.id) as LongTextAttribute;

      await Promise.all([
        appendWithSet(attributeClientA, ['a', 'b', 'c']),
        appendWithSet(attributeClientB, ['1', '2', '3']),
      ]);

      await waitFor(async () => (await attributeClientA.getValue())!.length === 17);
      await waitFor(async () => (await attributeClientB.getValue())!.length === 17);

      const convergedValueClientA = await attributeClientA.getValue();
      const convergedValueClientB = await attributeClientB.getValue();

      expect(convergedValueClientA).to.equal(convergedValueClientB);
      expect(convergedValueClientB).to.match(/<p>text[abc123]{6}<\/p>/);
      expect(convergedValueClientA!.length).to.equal(17);
    });
  });

  describe('attribute.change()', () => {
    it('makes sure the value converges on all clients', async () => {
      const [clientA] = await createClient();
      const [clientB] = await createClient();

      const attributeClientA = await clientA.Record.create('longText', '<p>text</p>') as LongTextAttribute;

      if (!attributeClientA.id) throw Error('Attribute should have an id. Something went wrong when creating it!');

      const attributeClientB = await clientB.Record.find(attributeClientA.id) as LongTextAttribute;

      applyChangesOnAttribute(attributeClientA, [
        LongTextChange.fromDiff('<p>text</p>', '<p>texta</p>'),
        LongTextChange.fromDiff('<p>texta</p>', '<p>textab</p>'),
        LongTextChange.fromDiff('<p>textab</p>', '<p>textabc</p>'),
      ]);

      applyChangesOnAttribute(attributeClientB, [
        LongTextChange.fromDiff('<p>text</p>', '<p>text1</p>'),
        LongTextChange.fromDiff('<p>text1</p>', '<p>text12</p>'),
        LongTextChange.fromDiff('<p>text12</p>', '<p>text123</p>'),
      ]);

      await waitFor(async () => (await attributeClientA!.getValue())!.length === 17);
      await waitFor(async () => (await attributeClientB!.getValue())!.length === 17);

      const convergedValueClientA = await attributeClientA.getValue();
      const convergedValueClientB = await attributeClientB.getValue();

      expect(convergedValueClientA).to.equal(convergedValueClientB);
      expect(convergedValueClientB).to.match(/<p>text[abc123]{6}<\/p>/);
      expect(convergedValueClientA!.length).to.equal(17);
    });

    it('makes sure the value converges on all clients when the changeset is not granular (make sure the serverChange is not a diff but a merge of the acutall changes send from the client)', async () => {
      const [clientA] = await createClient();
      const [clientB] = await createClient();

      const attributeClientA = await clientA.Record.create('longText', '<p>initial</p>') as LongTextAttribute;

      if (!attributeClientA.id) throw Error('Attribute should have an id. Something went wrong when creating it!');

      const attributeClientB = await clientB.Record.find(attributeClientA.id) as LongTextAttribute;

      applyChangesOnAttribute(attributeClientA, [
        LongTextChange.fromString('-e+f|<p>initialo</p>|<p>initial</p>'),
      ]);

      applyChangesOnAttribute(attributeClientB, [
        LongTextChange.fromString('-e+f|<p>initiald</p>|<p>initial</p>'),
      ]);

      await waitFor(async () => (await attributeClientA.getValue())!.length === 30);
      await waitFor(async () => (await attributeClientB.getValue())!.length === 30);

      const convergedValueClientA = await attributeClientA.getValue();
      const convergedValueClientB = await attributeClientB.getValue();

      expect(convergedValueClientA).to.equal(convergedValueClientB);
      expect(convergedValueClientA!.length).to.equal(30);
    });

    it('makes sure the value converges on all clients when there are more then one change on the server', async () => {
      const [clientA] = await createClient();
      const [clientB, clientBEventStream] = await createClient();

      const attributeClientA = await clientA.Record.create('longText', '<p>initial</p>') as LongTextAttribute;

      if (!attributeClientA.id) throw Error('Attribute should have an id. Something went wrong when creating it!');

      const attributeClientB = await clientB.Record.find(attributeClientA.id) as LongTextAttribute;

      clientBEventStream.pauseNotification();

      await applyChangesOnAttribute(attributeClientA, [
        LongTextChange.fromDiff('<p>initial</p>', '<p>initiala</p>'),
        LongTextChange.fromDiff('<p>initiala</p>', '<p>initialab</p>'),
      ]);

      await waitFor(async () => clientBEventStream.messagesWhilePaused.length === 2);

      await applyChangesOnAttribute(attributeClientB, [
        LongTextChange.fromDiff('<p>initial</p>', '<p>initial1</p>'),
      ]);

      clientBEventStream.unpauseNotification();

      await waitFor(async () => (await attributeClientA.getValue())!.length === 17);
      await waitFor(async () => (await attributeClientB.getValue())!.length === 17);

      const convergedValueClientA = await attributeClientA.getValue();
      const convergedValueClientB = await attributeClientB.getValue();

      expect(convergedValueClientA).to.equal(convergedValueClientB);
      expect(convergedValueClientA!.length).to.equal(17);
    });

    it('works when the value is an empty string', async () => {
      const [clientA] = await createClient();
      const [clientB] = await createClient();

      const attributeClientA = await clientA.Record.createLongText('');

      assert(attributeClientA.id);
      const attributeClientB = await clientB.Record.find(attributeClientA.id);

      assert(attributeClientB);

      expect(await attributeClientB?.getValue()).to.equal('');
    });
  });
});
