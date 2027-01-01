import { obsResolutions } from '../../main/constants';
import { alignResolution, parseResolution } from '../../main/resolution';

test('the listed resolutions are valid', () => {
  for (const r of obsResolutions) expect(parseResolution(r)).toBeDefined();
});

test.each(['', 'x', '1920', '1920x', '100x100', '9000x4000', '1920x1080x1'])(
  '%p is not valid',
  (r) => {
    expect(parseResolution(r)).toBeUndefined();
    expect(alignResolution(r)).toBeUndefined();
  },
);

test('rounds like OBS', () => {
  expect(alignResolution('5120x1440')).toBe('5120x1440');
  expect(alignResolution('1923x1081')).toBe('1920x1080');
});
