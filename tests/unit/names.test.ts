import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {parseCommand} from '../../services/api/commands.ts';
import {Refusal} from '../../services/lib/refusal.ts';

const nameOf = (name: string) =>
  parseCommand({requestId: randomUUID(), operation: 'account.create', data: {accountId: randomUUID(), name, accountType: 'cash', ownerUserId: null, currency: 'THB'}}).data.name;

test('names with characters nobody can see are refused', () => {
  for (const hidden of ['7', 'ad', '34f', '61c', '180e', '200b', '200c', '200d', '200e', '200f', '2028', '2029', '202a', '202e', '2060', '2064', '2066', '2069', '2800', '3164', 'fe0f', 'feff', 'ffa0', 'e0067'])
    for (const name of ['Wal{}let', 'Wallet{}x', '\u{1F469}{}x', '{}'])
      assert.throws(() => nameOf(name.replace('{}', String.fromCodePoint(Number.parseInt(hidden, 16)))), (error: unknown) => error instanceof Refusal && error.code === 'invalid_request' && error.details?.field === 'name', `${hidden} ${name}`);
  assert.throws(() => nameOf('Wallet\uFE0F'), Refusal);
});
test('names in other scripts and emoji are kept', () => {
  for (const name of ['เงินเก็บน้ำใจที่บ้าน', 'حساب التوفير', 'חשבון חיסכון', '日本円',
    'บ้าน \u{1F468}\u200D\u{1F469}\u200D\u{1F467}', '\u{1F469}\u{1F3FD}\u200D\u{1F4BB} Work', '\u{1F44D}\u{1F3FD}', '\u{1F3F3}\uFE0F\u200D\u{1F308} Trip', '1\uFE0F\u20E3 First', '\u2764\uFE0F', '\u2764\uFE0F\u200D\u{1F525}',
    '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F} Pounds'])
    assert.equal(nameOf(`  ${name} `), name.normalize('NFC'));
});
