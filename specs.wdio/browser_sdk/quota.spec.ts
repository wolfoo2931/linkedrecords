import { expect } from 'chai';
import Session from '../helpers/session';
import { insertQuotaEvent, queryFactCount } from '../helpers/testapp_client';

const mb = 1048576;

async function setQuota(nodeId, totalStorageAvailable) {
  await insertQuotaEvent(nodeId, totalStorageAvailable);
  await browser.pause(5000);
}

describe('quota', () => {
  beforeEach(Session.truncateDB);
  afterEach(Session.afterEach);
  after(Session.deleteBrowsers);

  it('is possible to retrieve the quota information of a user', async () => {
    const client = await Session.getOneSession();
    await setQuota(await client.getActorId(), 1 * mb);

    const quota = await client.getQuota();

    expect(quota).to.be.a('object');
    expect(quota.nodeId).to.eq(await client.getActorId());
    expect(quota.remainingStorageAvailable).to.be.a('number');
    expect(quota.totalStorageAvailable).to.be.a('number');

    expect(quota.totalStorageAvailable).to.be.eq(1 * mb);
    expect(quota.remainingStorageAvailable).to.be.at.most(quota.totalStorageAvailable);
  });

  it('ignores ids which can not belong to a record when calculating the used storage', async () => {
    const client = await Session.getOneSession();
    const { usedStorage: before } = await client.getQuota();

    await client.Record.createKeyValue({ x: 'x'.repeat(1024) });
    const { usedStorage: withRecord } = await client.getQuota();

    expect(withRecord).to.be.at.least(before + 1024);

    const invalidId = 'kv-not-a-uuid';
    await client.Fact.createAll([[await client.getActorId(), '$isAccountableFor', invalidId]]);
    expect(await queryFactCount(await client.getActorId(), '$isAccountableFor', invalidId)).to.eq(1);

    const { usedStorage: withInvalidId } = await client.getQuota();
    expect(withInvalidId).to.eq(withRecord);
  });

  it('is possible to assign a quota to a non user node', async () => {
    const client = await Session.getOneSession();
    await client.Fact.createAll([
      ['Thing', '$isATermFor', 'something'],
    ]);

    const org = await client.Record.createKeyValue({ x: 'x'.repeat(90 * 1024) });
    let quota = await client.getQuota(org.id);

    expect(quota.totalStorageAvailable).to.eql(0);
    expect(quota.remainingStorageAvailable).to.eql(0);

    await setQuota(org.id, 1 * mb);

    quota = await client.getQuota(org.id);

    expect(quota.totalStorageAvailable).to.eql(1 * mb);
    expect(quota.remainingStorageAvailable).to.eql(1 * mb);

    await client.Record.createKeyValue({ x: 'x'.repeat(90 * 1024) }, [
      [org.id!, '$isAccountableFor', '$it'],
      ['isA', 'Thing'],
    ]);

    quota = await client.getQuota(org.id);

    expect(quota.totalStorageAvailable).to.eql(1 * mb);
    expect(quota.remainingStorageAvailable).to.be.at.most(quota.totalStorageAvailable - 1);

    const smallerQuota = Math.ceil(0.05 * mb);
    await setQuota(org.id, smallerQuota);

    quota = await client.getQuota(org.id);
    expect(quota.totalStorageAvailable).to.eql(smallerQuota);

    // We should not be able anymore to create any more data
    await client.Record.createKeyValue({ y: 'y'.repeat(90 * 1024) }, [
      [org.id!, '$isAccountableFor', '$it'],
      ['isA', 'Thing'],
    ]);

    const { things } = await client.Record.findAll({
      things: [
        ['$it', 'isA', 'Thing'],
      ],
    });

    expect(things).to.be.an('array').with.lengthOf(1);
  });

  it('will block creation of attributes when no storage left', async () => {
    const client = await Session.getOneSession();
    await client.Fact.createAll([
      ['Thing', '$isATermFor', 'something'],
    ]);

    await setQuota(await client.getActorId(), Math.ceil(0.1 * mb));

    await client.Record.create('keyValue', { x: 'x'.repeat(90 * 1024) }, [
      ['isA', 'Thing'],
    ]);

    const beforeQuotaViolation = await client.getQuota();

    await client.Record.create('keyValue', { x: 'x'.repeat(90 * 1024) }, [
      ['isA', 'Thing'],
    ]);

    const afterQuotaViolation = await client.getQuota();

    const { things } = await client.Record.findAll({
      things: [
        ['$it', 'isA', 'Thing'],
      ],
    });

    expect(things).to.be.an('array').with.lengthOf(1);

    expect(beforeQuotaViolation.remainingStorageAvailable)
      .to.be.eq(afterQuotaViolation.remainingStorageAvailable);
  });

  it('will block change of attributes when no storage left', async () => {
    const client = await Session.getOneSession();
    await setQuota(await client.getActorId(), Math.ceil(0.1 * mb));

    const attribute = await client.Record.createKeyValue({ x: 'x'.repeat(90 * 1024) }, []);

    await attribute.patch({ y: 'y' });

    await browser.pause(500);

    let readFromDb = await client.Record.find(attribute.id!);
    let value = await readFromDb?.getValue();

    expect(Object.keys(value)).to.be.an('array').of.length(2);

    const beforeQuotaViolation = await client.getQuota();

    await attribute.patch({ z: 'z'.repeat(90 * 1024) });

    await browser.pause(500);

    const afterQuotaViolation = await client.getQuota();

    readFromDb = await client.Record.find(attribute.id!);
    value = await readFromDb?.getValue();

    expect(Object.keys(value)).to.be.an('array').of.length(2);

    expect(beforeQuotaViolation.remainingStorageAvailable)
      .to.be.eq(afterQuotaViolation.remainingStorageAvailable);
  });

  it('does not allow to lookup other users quota', async () => {
    const [user1, user2] = await Session.getTwoSessions();

    const quota = await user1.getQuota(await user2.getActorId());

    expect(quota).to.eql({});
  });

  it('does not allow to lookup quota if the user is not member of the attribute', async () => {
    const [user1, user2] = await Session.getTwoSessions();

    const team = await user1.Record.createKeyValue({});

    const authorizedQuotaLookup = await user1.getQuota(team.id);
    const unauthorizedQuotaLookup = await user2.getQuota(team.id);

    expect(unauthorizedQuotaLookup).to.eql({});
    expect(authorizedQuotaLookup).to.not.eql({});
  });
});
