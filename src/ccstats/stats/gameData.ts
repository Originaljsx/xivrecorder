import { ACTIONS, STATUSES } from 'pvp-log';
import { lang } from '../lang';

/** Made by scripts/icons.py. */
export const iconUrl = (icon: number) => `icons/${icon}.webp`;

export const getAction = (id: number) => {
  const action = ACTIONS[id];
  return action && { name: action[lang], icon: action.icon };
};

export const getStatus = (id: number) => {
  const status = STATUSES[id];
  return status && { name: status[lang], icon: status.icon, kind: status.kind };
};
