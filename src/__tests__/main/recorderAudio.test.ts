import noobs from 'noobs';
import { setSetting } from '../../config/settings';
import { configureAudio, recorderApi } from '../../main/recorder';
import { state } from '../../main/status';
import { AudioSourceType } from '../../main/types';

const mockSettings: Record<string, unknown> = {};
jest.mock('../../config/settings', () => ({
  getSettings: () => mockSettings,
  getSetting: (key: string) => mockSettings[key],
  setSetting: (key: string, value: unknown) => {
    mockSettings[key] = value;
  },
}));
jest.mock('../../main/window', () => ({
  getWindow: jest.fn(),
  redrawPreview: jest.fn(),
  reportError: jest.fn(),
  send: jest.fn(),
}));

const mic = {
  id: 'Mic',
  friendly: 'Virtual Mic',
  device: 'mic-1',
  volume: 1,
  type: AudioSourceType.INPUT,
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(noobs.CreateSource).mockImplementation((name) => name);
  jest
    .mocked(noobs.GetSourceProperties)
    .mockReturnValue([{ name: 'device_id', type: 'list', items: [] }]);
  setSetting('pushToTalk', false);
  setSetting('audioSources', [mic]);
});

test('keeps a microphone that is not connected yet', () => {
  configureAudio();
  expect(noobs.SetSourceSettings).toHaveBeenCalledWith('Mic', {
    device_id: 'mic-1',
  });
  expect(noobs.DeleteSource).not.toHaveBeenCalledWith('Mic');
  expect(mockSettings.audioSources).toMatchObject([{ device: 'mic-1' }]);
  expect(state.mic).toBe('listening');
});

test('push to talk mutes right away, and turning it off unmutes', () => {
  setSetting('pushToTalk', true);
  configureAudio();
  expect(noobs.SetMuteAudioInputs).toHaveBeenLastCalledWith(true);
  setSetting('pushToTalk', false);
  configureAudio();
  expect(noobs.SetMuteAudioInputs).toHaveBeenLastCalledWith(false);
});

test('the microphone status follows added and removed microphones', () => {
  setSetting('audioSources', []);
  configureAudio();
  expect(state.mic).toBe('none');
  recorderApi.createAudioSource('New', AudioSourceType.INPUT);
  expect(state.mic).toBe('listening');
  recorderApi.deleteAudioSource('New');
  expect(state.mic).toBe('none');
});
