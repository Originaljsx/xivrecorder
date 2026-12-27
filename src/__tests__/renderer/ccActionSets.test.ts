import { combineActions } from '../../renderer/components/PvpStats/ccActionSets';

const row = (id: number, n: number, isStatus = false) => ({
  id,
  isStatus,
  casts: n,
  targets: n,
  impacts: n,
  damage: n * 1000,
  heal: 0,
  statusHits: 0,
  statusMisses: 0,
});

test('puts related actions on one line and leaves the rest', () => {
  // Honing Dance: one part is cast and the other hits. Saber Dance: the
  // status of the same action only adds what it did.
  const list = combineActions([
    row(29422, 1),
    row(29558, 6),
    row(29420, 2),
    row(2022, 3, true),
    row(12345, 4),
    // An action that shares the status's number is not part of the set.
    row(2022, 5),
  ]);
  expect(list).toHaveLength(4);
  expect(list[0]).toMatchObject({ casts: 1, targets: 6, damage: 7000 });
  expect(list[1]).toMatchObject({ casts: 2, targets: 2, damage: 5000 });
  expect(list[2]).toMatchObject({ id: 12345, casts: 4 });
  expect(list[3]).toMatchObject({ id: 2022, casts: 5 });
});
