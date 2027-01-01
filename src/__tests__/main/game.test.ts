import { exec } from 'child_process';
import { isGameRunning, startGameWatch, stopGameWatch } from '../../main/game';

jest.mock('child_process', () => ({ exec: jest.fn() }));

type Answer = (error: Error | null, stdout: string) => void;

/** Answers the last check. */
const answer = (stdout: string) => {
  const done: unknown = jest.mocked(exec).mock.calls.at(-1)?.[1];
  (done as Answer)(null, stdout);
};

afterEach(stopGameWatch);

test('reports when the game starts and stops', () => {
  const onChange = jest.fn();
  startGameWatch(onChange);
  answer('ffxiv_dx11.exe  1234 Console');
  expect(onChange).toHaveBeenLastCalledWith(true);
  answer('INFO: No tasks are running');
  expect(onChange).toHaveBeenLastCalledWith(false);
});

test('ignores a check that ends after the watch was stopped', () => {
  const onChange = jest.fn();
  startGameWatch(onChange);
  stopGameWatch();
  answer('ffxiv_dx11.exe  1234 Console');
  expect(onChange).not.toHaveBeenCalled();
  expect(isGameRunning()).toBe(false);
});
