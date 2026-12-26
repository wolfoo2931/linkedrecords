/* eslint-disable max-len */

import { expect } from 'chai';
import { createClient, cleanupClients, truncateDB } from '../helpers';

function filterAutoCreatedFacts(facts) {
  return facts.filter((fact) => !['$isAccountableFor'].includes(fact.predicate));
}

describe('Fact', () => {
  beforeEach(truncateDB);
  afterEach(cleanupClients);

  describe('Facts.create()', () => {
    it('creates facts', async () => {
      const [client] = await createClient();
      const [otherClient] = await createClient();

      const hermanMelville = await client.Record.create('keyValue', { name: 'Herman Melville' });
      const mobyDick = await client.Record.create('keyValue', { title: 'Moby Dick' });
      const mobyDickSummary = await client.Record.create('longText', 'it is about a whale');
      const mobyDickContent = await client.Record.create('longText', 'the moby dick story');

      await client.Fact.createAll([
        ['Author', '$isATermFor', 'somebody who writes a book'],
        ['Book', '$isATermFor', 'a book'],
      ]);

      await client.Fact.createAll([
        [hermanMelville.id, 'isA', 'Author'],
        [mobyDick.id, 'isA', 'Book'],
        [hermanMelville.id, 'relatesTo', mobyDick.id],
        [mobyDickContent.id, 'relatesTo', mobyDick.id],
        [mobyDickSummary.id, 'relatesTo', mobyDick.id],
      ]);

      const hermanMelvilleFacts = filterAutoCreatedFacts(await otherClient.Fact.findAll({
        subject: [hermanMelville.id!],
      }));

      const mobyDickFacts = filterAutoCreatedFacts(await otherClient.Fact.findAll({
        subject: [mobyDick.id!],
      }));

      expect(hermanMelvilleFacts.length).to.be.equal(2);
      expect(mobyDickFacts.length).to.be.equal(1);

      if (!mobyDickFacts[0]) throw new Error('make ts happy');

      expect(mobyDickFacts[0].subject).to.be.equal(mobyDick.id);
      expect(mobyDickFacts[0].predicate).to.be.equal('isA');
      expect(mobyDickFacts[0].object).to.be.equal('Book');
    });

    it('does not allow to crate facts with special chars (only $ at the beginning and * at the end of the property name are allowed)');
    it('reports an error if the fact data does not fit into the database because of the text length');

    // describe('"*" predicate suffix');
    // describe('$isATermFor predicate');
    // describe('$isAccountableFor predicate');
  });

  // #94
  describe('a term description', () => {
    it('can contain punctuation', async () => {
      const [client] = await createClient();
      const description = "a string which contains plain text (Markdown), e.g. the user's notes: 50% done!";

      const created = await client.Fact.createAll([
        ['PlainTextFile', '$isATermFor', description],
      ]);

      expect(created).to.have.lengthOf(1);

      const found = await client.Fact.findAll({ subject: ['PlainTextFile'], predicate: ['$isATermFor'] });
      expect(found.map((fact) => fact.object)).to.eql([description]);
    });

    it('is the only object that can', async () => {
      const [client] = await createClient();
      const book = await client.Record.create('keyValue', { title: 'Moby Dick' });

      await client.Fact.createAll([['Book', '$isATermFor', 'a book']]);
      const response = await client.fetch('/facts', {
        method: 'POST',
        body: JSON.stringify([[book.id, 'isA', 'Book (hardcover)']]),
      });

      expect(response).to.equal(false);
      expect(await client.Fact.findAll({ subject: [book.id!], predicate: ['isA'] })).to.have.lengthOf(0);
    });
  });

  describe('a term', () => {
    ['Foo-2', 'Version2', 'a'.repeat(33)].forEach((term) => {
      it(`can not be declared as "${term}" and does not break the queries of other users`, async () => {
        const [client] = await createClient();
        const [otherClient] = await createClient();

        await client.Fact.createAll([['Book', '$isATermFor', 'a book']]);
        const book = await client.Record.createKeyValue({ title: 'Moby Dick' }, [['$it', 'isA', 'Book']]);

        const response = await otherClient.fetch('/facts', {
          method: 'POST',
          body: JSON.stringify([[term, '$isATermFor', 'some concept']]),
        });

        expect(response).to.equal(false);

        const { books } = await client.Record.findAll({ books: [['$it', 'isA', 'Book']] });
        expect(books.map((b) => b.id)).to.include(book.id);
      });
    });
  });

  describe('Facts.deleteAll', () => {
    it('deletes all facts if they exists', async () => {
      const [client] = await createClient();
      const [otherClient] = await createClient();

      const hermanMelville = await client.Record.create('keyValue', { name: 'Herman Melville' });
      const mobyDick = await client.Record.create('keyValue', { title: 'Moby Dick' });

      await client.Fact.createAll([
        ['Author', '$isATermFor', 'somebody who writes a book'],
        ['Book', '$isATermFor', 'a book'],
      ]);

      await client.Fact.createAll([
        [hermanMelville.id, 'isA', 'Book'],
        [mobyDick.id, 'isA', 'Book'],
      ]);

      const { books } = await otherClient.Record.findAll({
        books: [
          ['isA', 'Book'],
        ],
      });

      expect(books.length).to.be.equal(2);

      await client.Fact.deleteAll([
        [mobyDick.id!, 'isA', 'Book'],
      ]);

      const { books2 } = await otherClient.Record.findAll({
        books2: [
          ['isA', 'Book'],
        ],
      });

      expect(books2.length).to.be.equal(1);
    });

    it('is not allowed to delete term definition facts');
    it('archives delete facts');
  });

  describe('Facts.findAll()', () => {
    // TODO: test path: throw new Error(`$anything selector is only allowed in context of the following predicates: ${predicatedAllowedToQueryAnyObjects.join(', ')}`);

    it('finds facts by a object transitive isA relationship', async () => {
      const [client] = await createClient();
      const [otherClient] = await createClient();

      const todo = await client.Record.create('keyValue', { name: 'To-do', color: '#fff' });
      const openTodo = await client.Record.create('keyValue', { name: 'open To-do', color: '#ffa' });
      const importantOpenTodo = await client.Record.create('keyValue', { name: 'important open To-do', color: '#ff0' });

      await client.Fact.createAll([
        ['ContentType', '$isATermFor', 'some concept'],
      ]);

      await client.Fact.createAll([
        [todo.id, 'isA*', 'ContentType'],
        [openTodo.id, 'isA*', todo.id],
        [importantOpenTodo.id, 'isA*', openTodo.id],
      ]);

      const todos = filterAutoCreatedFacts(await otherClient.Fact.findAll({
        subject: [['isA*', 'ContentType']],
      }));

      expect(todos.length).to.be.equal(3);
    });

    it('finds no facts if object and subject set is empty', async () => {
      const [client] = await createClient();
      const [otherClient] = await createClient();

      const hermanMelville = await client.Record.create('keyValue', { name: 'Herman Melville' });
      const mobyDick = await client.Record.create('keyValue', { title: 'Moby Dick' });
      const mobyDickSummary = await client.Record.create('longText', 'it is about a whale');
      const mobyDickContent = await client.Record.create('longText', 'the moby dick story');

      await client.Fact.createAll([
        ['Author', '$isATermFor', 'some concept'],
        ['Book', '$isATermFor', 'some concept'],
      ]);

      await client.Fact.createAll([
        [hermanMelville.id, 'isA', 'Author'],
        [mobyDick.id, 'isA', 'Book'],
        [hermanMelville.id, 'relatesTo', mobyDick.id],
        [mobyDickContent.id, 'relatesTo', mobyDick.id],
        [mobyDickSummary.id, 'relatesTo', mobyDick.id],
      ]);

      const hermanMelvilleFacts = filterAutoCreatedFacts(await otherClient.Fact.findAll({
        subject: [hermanMelville.id!],
      }));

      const mobyDickFacts = filterAutoCreatedFacts(await otherClient.Fact.findAll({
        subject: [mobyDick.id!],
      }));

      expect(hermanMelvilleFacts.length).to.be.equal(2);
      expect(mobyDickFacts.length).to.be.equal(1);

      if (!mobyDickFacts[0]) throw new Error('make ts happy');

      expect(mobyDickFacts[0].subject).to.be.equal(mobyDick.id);
      expect(mobyDickFacts[0].predicate).to.be.equal('isA');
      expect(mobyDickFacts[0].object).to.be.equal('Book');

      const facts = filterAutoCreatedFacts(await client.Fact.findAll({
        subject: [
          ['isA', 'ContentType'],
        ],
        predicate: [
          'isA',
          'relatesTo',
        ],
        object: [
          ['isA', 'ContentType'],
        ],
      }));

      expect(facts.length).to.be.equal(0);
    });

    it('finds facts', async () => {
      const [client] = await createClient();
      const [otherClient] = await createClient();

      const hermanMelville = await client.Record.create('keyValue', { name: 'Herman Melville' });
      const mobyDick = await client.Record.create('keyValue', { title: 'Moby Dick' });
      const mobyDickSummary = await client.Record.create('longText', 'it is about a whale');
      const mobyDickContent = await client.Record.create('longText', 'the moby dick story');

      await client.Fact.createAll([
        ['AuthorizedUser', '$isATermFor', 'some concept'],
        ['Book', '$isATermFor', 'some concept'],
        ['Author', '$isATermFor', 'some concept'],
        ['ContentType', '$isATermFor', 'some concept'],
        ['User', '$isATermFor', 'some concept'],
      ]);

      await client.Fact.createAll([
        ['AuthorizedUser', 'isNarrowConceptOf', 'User'],
        ['Book', 'isNarrowConceptOf', 'ContentType'],
        ['Author', 'isNarrowConceptOf', 'ContentType'],
        ['Author', 'relatesTo', 'Book'],

        [mobyDick.id, 'isA', 'Book'],
        [hermanMelville.id, 'isA', 'Author'],
        [hermanMelville.id, 'relatesTo', mobyDick.id],
        [mobyDickContent.id, 'relatesTo', mobyDick.id],
        [mobyDickSummary.id, 'relatesTo', mobyDick.id],
      ]);

      await client.Fact.createAll([
        ['Author', 'hasPartnershipWith', 'ThePublisherClub'],
      ]);

      const hermanMelvilleFacts = filterAutoCreatedFacts(await otherClient.Fact.findAll({
        subject: [hermanMelville.id!],
      }));

      const mobyDickFacts = filterAutoCreatedFacts(await otherClient.Fact.findAll({
        subject: [mobyDick.id!],
      }));

      expect(hermanMelvilleFacts.length).to.be.equal(2);
      expect(mobyDickFacts.length).to.be.equal(1);

      if (!mobyDickFacts[0]) throw new Error('make ts happy');

      expect(mobyDickFacts[0].subject).to.be.equal(mobyDick.id);
      expect(mobyDickFacts[0].predicate).to.be.equal('isA');
      expect(mobyDickFacts[0].object).to.be.equal('Book');

      const facts = filterAutoCreatedFacts(await otherClient.Fact.findAll([
        {
          subject: [['isNarrowConceptOf', 'ContentType']],
          object: [['isNarrowConceptOf', 'ContentType']],
        },
        {
          subject: [['isNarrowConceptOf', 'ContentType']],
          object: ['ContentType'],
        },
      ]));

      expect(facts.length).to.be.equal(3);
      expect(facts.filter((fact) => fact.subject === 'Book' && fact.object === 'ContentType')).to.have.lengthOf(1);
      expect(facts.filter((fact) => fact.subject === 'Author' && fact.object === 'ContentType')).to.have.lengthOf(1);
      expect(facts.filter((fact) => fact.subject === 'Author' && fact.object === 'Book')).to.have.lengthOf(1);
      expect(facts.filter((fact) => fact.subject === 'Author' && fact.object === 'ThePublisherClub')).to.have.lengthOf(0);
    });

    // #218
    it('matches facts whose subject or object is any of several ids', async () => {
      const [client] = await createClient();

      const mobyDick = await client.Record.create('keyValue', { title: 'Moby Dick' });
      const ulysses = await client.Record.create('keyValue', { title: 'Ulysses' });
      const author = await client.Record.create('keyValue', { name: 'Herman Melville' });

      await client.Fact.createAll([['Book', '$isATermFor', 'a book']]);
      await client.Fact.createAll([
        [mobyDick.id, 'isA', 'Book'],
        [ulysses.id, 'isA', 'Book'],
        [author.id, 'wrote', mobyDick.id],
      ]);

      const books = await client.Fact.findAll({ subject: [mobyDick.id!, ulysses.id!], predicate: ['isA'] });
      expect(books.map((fact) => fact.subject).sort()).to.eql([mobyDick.id, ulysses.id].sort());

      const wrote = await client.Fact.findAll({ predicate: ['wrote'], object: [mobyDick.id!, ulysses.id!] });
      expect(wrote.map((fact) => fact.subject)).to.eql([author.id]);
    });

    it('answers 400 for a subject or object that is not an id', async () => {
      const [client] = await createClient();
      const [otherClient] = await createClient();

      const mobyDick = await client.Record.create('keyValue', { title: 'Moby Dick' });
      await client.Fact.createAll([['Book', '$isATermFor', 'a book']]);
      await client.Fact.createAll([[mobyDick.id, 'isA', 'Book']]);

      const notAnId = "x') OR ('1'='1";

      const token = await otherClient.getAccessToken();
      const statuses = await Promise.all(['subject', 'object'].map(async (field) => {
        const params = new URLSearchParams({ [field]: JSON.stringify(['kv-1', notAnId]) });
        const response = await fetch(`http://localhost:3000/facts?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        return response.status;
      }));

      expect(statuses).to.eql([400, 400]);
    });
  });
});
