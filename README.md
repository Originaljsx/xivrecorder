# XIV Recorder

Screen recorder for Final Fantasy XIV. It reads IINACT's log files and records your fights automatically.

![A Crystalline Conflict recording in XIV Recorder](docs/images/recordings.jpg)

It records:
- Crystalline Conflict (CC) matches
- Savage and Ultimate raid pulls, one video per pull
- Anything else, with [manual recording](#manual-recording)

## Before you start

- FFXIV has no combat log of its own, so you need IINACT or ACT installed and running.
- Open XIV Recorder before you enter the instance. If it misses the zone change, it won't record.

## How to Use

### 1. Download & Install

Download and run the latest installer from the [Releases](https://github.com/Originaljsx/xivrecorder/releases) page.

### 2. Set Up IINACT (Log Parser)

IINACT is a Dalamud plugin that writes the log files XIV Recorder reads.

#### Get set up with Dalamud

IINACT needs Dalamud, which comes with these launchers:

- **Windows**: Use [XIVLauncher](https://goatcorp.github.io/)
- **macOS**: Use [XIV on Mac](https://www.xivmac.com/)
- **Linux / Steam Deck**: Use [XIVLauncher.Core](https://github.com/goatcorp/XIVLauncher.Core)

#### Add the IINACT repository

IINACT isn't on the official plugin list, so add its repository first.

1. Start the game. Dalamud has loaded if its logo is in the top left corner of the title screen.
2. Hover over the Dalamud icon and click **Plugin Installer**, then click **Settings**.
3. Navigate to the **Experimental** tab and scroll to **Custom Plugin Repositories**.
4. Paste the following URL into an available text field:
   ```
   https://raw.githubusercontent.com/marzent/IINACT/main/repo.json
   ```
5. Click **+**, then click the **Save** (diskette) icon.
6. Ensure the **Enabled** checkbox next to IINACT is ticked.

#### Install and enable IINACT

1. Close Settings and go back to **Plugin Installer**.
2. Search for **IINACT** and install it.

#### Configure IINACT logging

1. Type `/iinact` in chat to open its settings.
2. Change the logging filter from None to **Party**. XIV Recorder can't detect fights without this.

For more details, see the [IINACT installation guide](https://www.iinact.com/installation/).

[ACT](https://advancedcombattracker.com/) with OverlayPlugin also works instead of IINACT.

Report problems with IINACT itself at https://github.com/marzent/IINACT.

### 2b. (Optional, recommended) Install PvpStats for CC results & scoreboards

The IINACT log doesn't say who won a CC match. With the
[PvpStats](https://github.com/wrath16/PvpStats) Dalamud plugin installed, XIV Recorder gets the
result and scoreboard from there.

1. Type `/xlplugins` in chat, search for **PvpStats** and install it. It's on the official plugin
   list, so you don't need to add a repository.
2. Leave it enabled while you play.

XIV Recorder finds the PvpStats database by itself and links each recording a few seconds after the
video is saved. To turn this off, use **Settings → Import PvpStats results**.

### 3. Configure XIV Recorder

1. Open **Settings**.
2. Set **Storage Path** to the folder you want recordings in.
3. Check the **IINACT Log Path**. XIV Recorder detects your IINACT log directory on first launch
   (including a OneDrive-redirected Documents folder) and warns you if the configured folder has
   no `Network_*.log` files but IINACT is writing somewhere else.
4. Pick what to record (Crystalline Conflict, Raids).
5. Under **Scene**, set the resolution, [audio](#audio) and
   [encoder](#video-quality-and-file-size).

### Audio

On the **Scene** page, under **Audio**, add one or more sources:

| Source | Records |
|---|---|
| **FFXIV Game Audio** | Only the sound from Final Fantasy XIV. Discord, music and notifications are left out. Works even if the game isn't running yet. Needs Windows 10 (2004) or newer. |
| **Speaker** | Everything your PC plays (game, Discord, music, ...). |
| **Microphone** | Your voice. Supports push to talk, noise suppression and forcing mono. |
| **Application** | Any other single program, e.g. Discord only. |

For game sound only, remove the Speaker source and add **FFXIV Game Audio**. For game sound plus
your voice, add **FFXIV Game Audio** and a **Microphone**.

Click a source's speaker icon to mute or unmute it. Changing its volume also unmutes it.

A source can go to any of six audio **tracks**. XIV Recorder and most players only play track 1, so
keep everything you want to hear on it. The others are for video editing: with the game on tracks 1
and 2 and your microphone on 1 and 3, you get a full mix plus game and voice separately.

### Video quality and file size

- **Encoder**: hardware encoders (NVIDIA, AMD, Intel) barely affect your FPS, so use one if you
  can. **H.265 (HEVC)** and **AV1** files are smaller than H.264 at the same quality, but need
  **Hardware Rendering** (Settings → Application) to play in XIV Recorder. The wand button picks
  one for your PC.
- **FPS**: 30 roughly halves file size and encoder load compared to 60.
- **Quality**: start with High and lower it if the files are too big.
- **Max Disk Storage**: the oldest unlocked recordings are deleted automatically to stay under
  the limit. Lock a recording (padlock button) to keep it.

A recording's metadata has its encoder and file size, if you want to compare settings.

### 4. Testing It Works

With the game running, click the test icon to make a short test recording.

### Manual recording

To record something XIV Recorder doesn't detect by itself (dungeons, trials, duels, ...):

1. Go to **Settings → Game → Manual Settings** and turn on **Manual Recording**.
2. Optionally set a **Start/Stop Hotkey** and turn on **Sound Alert** to hear when it starts and stops.
3. With FFXIV running, press the hotkey, or the play button next to **Manual** in the side menu.
   Press it again to stop. The video appears under **Manual**.

A manual recording runs until you stop it or close the game. A CC match or raid pull that happens
during it is part of that video and doesn't get a recording of its own. You can't start a manual
recording while an automatic one is running.

### 5. Viewing a CC recording's stats

The CC screens are laid out like PvpStats' own windows.

- **Side panel:** select a Crystalline Conflict recording and open the side panel (arrow button at
  the top right of the video page). If the match is linked to PvpStats it shows the result, both
  teams, your rank change (ranked only) and the scoreboard. Your own row is yellow.
- **Match Details:** this button opens a window with the same tabs as the plugin:
  - **Scoreboard:** sortable; right-click the header to show extra columns (per-life stats, KDA),
    toggle team contributions and team totals.
  - **Timeline:** every knockout, Limit Break, checkpoint breach and map event with the progress
    at the time. Click a row to jump there in the video.
  - **Graphs:** crystal position, team progress and checkpoint progress over time. Click a
    knockout or Limit Break icon to jump there in the video.
  - **Actions:** key casts (Recuperate, Guard, Purify, Elixir, Sprint, medkits) per player, or
    one player's full action and status table.
  - **Replay:** the match played back on the arena, in 3D or 2D. *Simple 2D* uses the map.

  ![The 3D replay of a match](docs/images/replay.jpg)

- **Timeline markers:** Limit Breaks (All / Team / Own / None) and match events (checkpoints,
  overtime, map hazards) can be shown on the video's seek bar from the marker toggles.

### 6. CC Stats page

**CC Stats** in the side menu is a port of the PvpStats CC tracker. It has every match in the PvpStats
database, recorded or not, and is hidden when the PvpStats import is off.

![The Summary tab of the CC Stats page](docs/images/cc-stats.jpg)

- **Filters:** queue, arena, time range, your job or role, other player (teammate/opponent/job),
  result, duration, favorites, tags, and "recorded matches only".
- **Matches:** your match history, 100 per page. Click one for its Match Details, which has a
  button to watch the recording if there is one.
- **Summary, Records, Jobs, Players, Credit:** the same tables, records and crystal credit graph
  as the plugin. Right-click table headers in Jobs and Players to show more columns.

Icons and action names come from [XIVAPI](https://v2.xivapi.com) and are cached. Only game IDs are sent
to it. Favorites and tags can only be changed in the plugin.

## Supported Content

| Content Type | Support |
|---|---|
| Crystalline Conflict (Ranked/Casual/Custom) | Yes |
| CC scoreboard, timeline & stats via PvpStats | Yes (optional plugin) |
| Savage Raids | Yes |
| Ultimate Raids | Yes |
| Normal Raids | No |
| Dungeons | No |
| Trials | No |

## Supported Platforms

| OS | Support |
|---|---|
| Windows | Yes |
| Mac | No |
| Linux | No |

## How It Works

### Crystalline Conflict

Recording starts when the match does (ActorControl COMMENCE) and stops when it ends. Whoever is in
your base when you zone in is on your team.

The result comes from PvpStats if the match is linked. Otherwise XIV Recorder follows the crystal and
gives the win to the team that pushed it furthest, which is also the game's rule when time runs out.
That can be wrong when both teams' progress is within about 0.1, and the log doesn't show how a tie was
broken. With neither, the match is saved as a loss. `resultSource` in the recording's metadata says
which one was used: `pvpstats`, `crystal` or `unknown`.

### PvpStats integration

PvpStats saves every CC match to `%APPDATA%\XIVLauncher\pluginConfigs\PvpStats\data.db`.

- `pvpstats-export.exe` (source in `tools/pvpstats-export`, .NET 8 and LiteDB) copies the database and
  its log file to a temp folder, so it never locks the original, and exports the new matches as JSON.
- A recording is linked to the closest match on the same arena that started within two minutes of it.
  Both times come from the same game event, so they're normally less than a second apart.
- The match goes into the `pvpStats` block of the recording's metadata, and sets the result and the
  Astra/Umbra teams.
- Linking runs when a CC video is saved, then again after 5s, 20s, 60s and 3 min in case PvpStats
  hasn't written the match yet. Recordings that aren't linked are also tried each time the app starts.
- The match timeline and the CC Stats page are read from the database when you open them.

If PvpStats isn't installed or its database can't be found, the reason is in the log.

### Savage & Ultimate Raids

- Each pull is its own recording, from entering combat to leaving it (InCombat), with 5 seconds
  before and 2 after.
- Kill or wipe comes from the VICTORY and FADE_OUT events.
- Pulls are numbered within a duty.

## Bugs, suggestions and contributing

[Open an issue](https://github.com/Originaljsx/xivrecorder/issues). Pull requests are welcome too.

## Acknowledgements

XIV Recorder started as a fork of Warcraft Recorder by aza547, adapted for FFXIV with
permission. Thank you to its author and contributors. Recording is done by
[OBS](https://obsproject.com/) through [noobs](https://www.npmjs.com/package/noobs).
