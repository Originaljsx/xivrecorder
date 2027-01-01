import { faArrowRotateLeft } from '@fortawesome/free-solid-svg-icons/faArrowRotateLeft';
import { faPlus } from '@fortawesome/free-solid-svg-icons/faPlus';
import { faTrash } from '@fortawesome/free-solid-svg-icons/faTrash';
import { useState, type ReactNode } from 'react';
import { t } from '../lang';
import { WebsiteSettings } from '../upload/WebsiteSettings';
import FaIcon from './FaIcon';
import FloatingWindow, { type Size } from './FloatingWindow';
import {
  ImButton,
  ImCheckbox,
  ImCombo,
  ImInput,
  ImSlider,
  ImTabBar,
  HelpMarker,
  Separator,
} from './imgui';
import {
  changeSettings,
  DEFAULT_COLORS,
  DEFAULT_SETTINGS,
  useFlag,
  useSettings,
  type ColorKey,
  type Flag,
  type PlayerLink,
} from './settings';

const COLOR_ROWS: [key: ColorKey, label: string][][] = [
  [
    ['header', 'Headers'],
    ['favorite', 'Favorites'],
  ],
  [
    ['win', 'Wins'],
    ['loss', 'Losses'],
    ['other', 'Draws'],
  ],
  [
    ['localPlayer', 'Local Player'],
    ['playerTeam', 'Player Team'],
    ['enemyTeam', 'Enemy Team'],
  ],
  [
    ['tank', 'Tank'],
    ['healer', 'Healer'],
    ['melee', 'Melee'],
  ],
  [
    ['ranged', 'Ranged'],
    ['caster', 'Caster'],
  ],
  [
    ['statHigh', 'High stat'],
    ['statLow', 'Low stat'],
  ],
  [
    ['playerRowText', 'Player row text'],
    ['teamRowText', 'Team row text'],
  ],
];

const Header = ({ children }: { children: string }) => (
  <div style={{ color: useSettings().colors.header }}>{t(children)}</div>
);

const FlagBox = ({
  flag,
  label,
  help,
}: {
  flag: Flag;
  label: string;
  help?: string;
}) => {
  const [on, setOn] = useFlag(flag);
  return (
    <div>
      <ImCheckbox
        checked={on}
        onChange={setOn}
        label={label}
        {...(help && { help })}
      />
    </div>
  );
};

const AlphaSlider = ({
  setting,
  label,
}: {
  setting: 'teamRowAlpha' | 'playerRowAlpha';
  label: string;
}) => (
  <div className="flex items-center gap-2">
    <ImSlider
      value={useSettings()[setting]}
      onChange={(alpha) => changeSettings({ [setting]: alpha })}
      min={0}
      max={1}
      step={0.01}
      label={label}
      width={280}
    />
    <ImButton
      icon
      tip="Reset"
      onClick={() => changeSettings({ [setting]: DEFAULT_SETTINGS[setting] })}
    >
      <FaIcon icon={faArrowRotateLeft.icon} />
    </ImButton>
  </div>
);

const Colors = () => {
  const { colors } = useSettings();
  const [before] = useState(colors);
  return (
    <>
      <div className="flex items-center gap-2">
        <ImButton onClick={() => changeSettings({ colors: DEFAULT_COLORS })}>
          Reset to Defaults
        </ImButton>
        <ImButton onClick={() => changeSettings({ colors: before })}>
          Revert Changes
        </ImButton>
        <HelpMarker text="Colors will lock in after this window is closed." />
      </div>
      {COLOR_ROWS.map((row) => (
        <div key={row[0]?.[0]} className="grid grid-cols-3">
          {row.map(([key, label]) => (
            <label key={key} className="flex items-center gap-1">
              <input
                type="color"
                className="im-color"
                value={colors[key]}
                onChange={(e) =>
                  changeSettings({
                    colors: { ...colors, [key]: e.target.value },
                  })
                }
              />
              {t(label)}
            </label>
          ))}
        </div>
      ))}
    </>
  );
};

const Interface = () => {
  const { stretchColumns, filterHeight } = useSettings();
  return (
    <>
      <Header>General</Header>
      <div className="flex items-center gap-1">
        <ImCombo
          value={stretchColumns ? 'Stretch' : 'Fixed'}
          options={['Fixed', 'Stretch']}
          onChange={(style) =>
            changeSettings({ stretchColumns: style === 'Stretch' })
          }
          width="25%"
        />
        {t('Column styles')}
      </div>
      <Separator />
      <Header>Tracker Window</Header>
      <ImSlider
        value={filterHeight}
        onChange={(height) => changeSettings({ filterHeight: height })}
        min={100}
        max={500}
        label="Filter child height"
        width={280}
      />
      <FlagBox flag="colorScaleStats" label="Color scale stat values" />
      <Separator />
      <Header>Match Details Window</Header>
      <FlagBox flag="showBackgroundImage" label="Show background image" />
      <FlagBox flag="playerTeamLeft" label="Always show player team on left" />
      <FlagBox
        flag="anchorTeamStats"
        label="Anchor team stats"
        help="Team stat rows will not be affected by sorting."
      />
      <AlphaSlider setting="teamRowAlpha" label="Team row alpha" />
      <AlphaSlider setting="playerRowAlpha" label="Player row alpha" />
      <Separator />
      <Header>Colors</Header>
      <Colors />
    </>
  );
};

const NEW_LINK: PlayerLink = { main: '', linked: '', isUnlink: false };

const LinkRow = ({
  link,
  change,
  button,
}: {
  link: PlayerLink;
  change: (link: PlayerLink) => void;
  button: ReactNode;
}) => (
  <div className="flex items-center gap-2 mb-1">
    <ImInput
      value={link.main}
      onChange={(main) => change({ ...link, main })}
      hint="Enter main player"
      width="100%"
    />
    <ImCombo
      value={link.isUnlink ? 'IS NOT' : 'IS'}
      options={['IS', 'IS NOT']}
      onChange={(verb) => change({ ...link, isUnlink: verb === 'IS NOT' })}
      width={110}
    />
    <ImInput
      value={link.linked}
      onChange={(linked) => change({ ...link, linked })}
      hint="Enter linked player"
      width="100%"
    />
    {button}
  </div>
);

/** "First Last World" */
const isAlias = (text: string) => text.trim().split(/\s+/).length === 3;

const Links = () => {
  const { links } = useSettings();
  const [drafts, setDrafts] = useState(links);
  const [added, setAdded] = useState(NEW_LINK);
  const [isSaved, setIsSaved] = useState(false);
  const save = () => {
    const all = [...drafts, added].filter(
      ({ main, linked }) => isAlias(main) && isAlias(linked),
    );
    setDrafts(all);
    setAdded(NEW_LINK);
    changeSettings({ links: all });
    setIsSaved(true);
  };
  return (
    <>
      <FlagBox
        flag="playerLinking"
        label="Enable player linking"
        help="Enable combining of player stats with different aliases linked with the same unique character or player."
      />
      <FlagBox
        flag="manualLinking"
        label="Enable manual linking"
        help={
          'Use the manual tab to create player links by hand, such as for your own name changes or known alt characters.\n\n' +
          'Enter format as <player name> <home world>'
        }
      />
      <div className="im-child flex-1">
        {drafts.map((link, i) => (
          <LinkRow
            key={i}
            link={link}
            change={(next) => setDrafts(drafts.with(i, next))}
            button={
              <ImButton
                icon
                tip="Remove"
                onClick={() => setDrafts(drafts.toSpliced(i, 1))}
              >
                <FaIcon icon={faTrash.icon} />
              </ImButton>
            }
          />
        ))}
        <LinkRow
          link={added}
          change={setAdded}
          button={
            <ImButton
              icon
              tip="Add Link"
              onClick={() => {
                setDrafts([...drafts, added]);
                setAdded(NEW_LINK);
              }}
            >
              <FaIcon icon={faPlus.icon} />
            </ImButton>
          }
        />
      </div>
      <div className="flex items-center gap-2">
        <ImButton onClick={save}>Save</ImButton>
        {isSaved && t('Saved!')}
        <span className="ml-auto">
          <ImButton
            onClick={() => {
              setDrafts(links);
              setAdded(NEW_LINK);
            }}
          >
            Cancel
          </ImButton>
        </span>
      </div>
    </>
  );
};

const TABS = {
  Interface,
  'Player Links': Links,
  Website: WebsiteSettings,
};
export type Tab = keyof typeof TABS;
const TAB_NAMES: Tab[] = ['Interface', 'Player Links', 'Website'];

const SettingsWindow = ({
  first,
  layer,
  onClose,
}: {
  /** Tab to open with. */
  first: Tab;
  layer: number;
  onClose: () => void;
}) => {
  const [tab, setTab] = useState<Tab>(first);
  const [collapsed, setCollapsed] = useState(false);
  const [size, setSize] = useState<Size>({ width: 560, height: 640 });
  const Page = TABS[tab];
  return (
    <FloatingWindow
      title={t('PvP Tracker Settings')}
      size={size}
      minSize={{ width: 400, height: 400 }}
      layer={layer}
      isOnTop
      onFocus={() => undefined}
      onClose={onClose}
      onResize={setSize}
      collapsed={collapsed}
      onCollapse={setCollapsed}
    >
      <ImTabBar tabs={TAB_NAMES} active={tab} onChange={setTab} />
      <div className="flex flex-col gap-1 flex-1 min-h-0 overflow-auto">
        <Page />
      </div>
    </FloatingWindow>
  );
};

export default SettingsWindow;
