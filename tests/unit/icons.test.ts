import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {categoryIcons, iconGroups, rowIcons} from '../../apps/pwa/src/category-icons.ts';
import {ICONS} from '../../services/api/icons.ts';

const migration = readFileSync(new URL('../../database/migrations/V4__budgets_and_icons.sql', import.meta.url), 'utf8');

test('the website has a drawing for every icon that the API takes, and no other', () => {
  assert.deepEqual([...ICONS].sort(), Object.keys(categoryIcons).sort());
  assert.equal(new Set(Object.values({...categoryIcons, ...rowIcons})).size, ICONS.length + Object.keys(rowIcons).length);
  // A row that has no category never looks like one that has.
  for (const name of Object.keys(rowIcons)) assert.ok(!ICONS.includes(name), name);
});
test('every icon can be chosen once, by a name of its own in both languages', () => {
  const named = iconGroups.flatMap(({icons}) => Object.entries(icons));
  assert.deepEqual(named.map(([icon]) => icon).sort(), [...ICONS].sort());
  for (const language of [0, 1]) assert.equal(new Set(named.map(([, label]) => label[language])).size, ICONS.length);
});
test('the database takes every one of them, and the first categories use only these', () => {
  const form = /CHECK \(icon ~ '(.+)'\)/.exec(migration)?.[1];
  assert.ok(form);
  for (const name of ICONS) assert.match(name, new RegExp(form));
  const used = [...migration.matchAll(/^ {2}\('(?:expense|income)', .*, '(.*)'\),?$/gm)].map(([, name]) => name);
  assert.equal(used.length, 19);
  assert.deepEqual(used.filter(name => !ICONS.includes(name)), []);
});
