# XIV Recorder

Match history, stats and replays for Crystalline Conflict in Final Fantasy XIV, from your ACT or IINACT logs. It can also record your games.

![The Summary tab of the CC Stats page](docs/images/cc-stats.jpg)

Recording is off until you turn it on in the settings. It can record:
- Crystalline Conflict (CC) matches
- Savage and Ultimate raid pulls, one video per pull
- Anything else, with [manual recording](#manual-recording)

## Before you start

- You need [ACT](https://advancedcombattracker.com/) with the FFXIV plugin, or [IINACT](https://www.iinact.com/).
- Open XIV Recorder and ACT or IINACT before you queue, and keep both open until the match is over.

## How to Use

### 1. Download & Install

Download and run the latest installer from the [Releases](https://github.com/Originaljsx/xivrecorder/releases) page.

If you use ACT, you can go to [CC Stats](#3-cc-stats). The next step is for IINACT.

### 2. Set Up IINACT

IINACT is a Dalamud plugin that writes the same log files as ACT.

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

Report problems with IINACT itself at https://github.com/marzent/IINACT.

### 3. CC Stats

A match shows up within a minute after it ends. Matches in your old logs are added when you first open
XIV Recorder. Their scores are counted from the log, so they can be slightly off, and they don't have
your rank.

If there are no matches, check the **ACT or IINACT Log Path** in the settings.

- **Matches:** your match history. Click a match for its details:
  - **Scoreboard:** sortable; right-click the header to show extra columns.
  - **Timeline:** every knockout, Limit Break, checkpoint and map event with the progress at the time.
  - **Graphs:** crystal position, team progress and checkpoint progress over time.
  - **Actions:** the actions and statuses of each player.
  - **Replay:** the match played back on the arena, in 3D or 2D.
- **Summary, Records, Jobs, Players, Credit:** your stats, filtered by queue, rank, arena, time, job or
  player.

![The 3D replay of a match](docs/images/replay.jpg)

#### With PvP Tracker

If you also play with the [PvP Tracker](https://github.com/wrath16/PvpStats) plugin, its matches are added
to CC Stats too, with their exact scores and ranks. A match that's in both is shown once. To turn this
off, use **Settings → Import PvP Tracker matches**.

#### Sharing on ccstats

You can upload your ranked matches to [ccstats.vercel.app](https://ccstats.vercel.app), which has player
pages and rankings. XIV Recorder asks once if you want to. You can change it later in the settings (the
gear on the Matches tab), under **Website**.

### 4. Recording

![A Crystalline Conflict recording in XIV Recorder](docs/images/recordings.jpg)

1. Open **Settings** and turn on **Record Videos**.
2. Set **Disk Storage Folder** to the folder you want recordings in.
3. Pick what to record (Crystalline Conflict, Raids).
4. Under **Scene**, set the resolution, [audio](#audio) and
   [encoder](#video-quality-and-file-size).
5. With the game running, click the test icon to make a short test recording.

Recorded matches have a film icon in CC Stats. Right-click one to watch it. While you watch a recording,
click a row of its timeline or an icon in its graphs to jump there, and use **Sync video** in the replay.
Limit Breaks and match events can be shown on the seek bar.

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
  **Hardware Rendering** (in the settings) to play in XIV Recorder. The wand button picks
  one for your PC.
- **FPS**: 30 roughly halves file size and encoder load compared to 60.
- **Quality**: start with High and lower it if the files are too big.
- **Max Disk Storage**: the oldest unlocked recordings are deleted automatically to stay under
  the limit. Lock a recording (padlock button) to keep it.

A recording's metadata has its encoder and file size, if you want to compare settings.

### Manual recording

To record something XIV Recorder doesn't detect by itself (dungeons, trials, duels, ...):

1. Go to **Settings** and turn on **Manual Recording**.
2. Optionally set a **Start/Stop Hotkey** and turn on **Sound Alert** to hear when it starts and stops.
3. With FFXIV running, press the hotkey, or the play button next to **Manual** in the side menu.
   Press it again to stop. The video appears under **Manual**.

A manual recording runs until you stop it or close the game. A CC match or raid pull that happens
during it is part of that video and doesn't get a recording of its own. You can't start a manual
recording while an automatic one is running.

## Supported Content

| Content Type | Support |
|---|---|
| Crystalline Conflict (Ranked/Casual/Custom) | Yes |
| CC scoreboard, timeline, stats & replay | Yes |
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

The scoreboard comes from the results screen that the game sends ACT. Without it, for example in old logs,
it's counted from the log. The Series EXP you got says who won. Custom matches don't give any, so there it's
the team that got furthest, or that got there first. Matches are left out if their log doesn't say who won, like
most old custom matches from ACT without OverlayPlugin.

Where the crystal was comes from the game while XIV Recorder is open, or from OverlayPlugin's lines in the
log. If neither has the whole match, the crystal and the progress aren't shown.

A recording belongs to the closest match on the same arena that started within two minutes of it.

### PvP Tracker

`pvpstats-export.exe` (source in `tools/pvpstats-export`, .NET 8 and LiteDB) copies the plugin's database
to a temp folder, so it never locks the original, and exports the matches as JSON. A match is the same as
one from the log if it's on the same arena with the same players, started within 5 minutes of it and is
as long to within 5 seconds.

Matches from the plugin are only shown. XIV Recorder doesn't upload them or change them.

### Savage & Ultimate Raids

- Each pull is its own recording, from entering combat to leaving it (InCombat), with 5 seconds
  before and 2 after.
- Kill or wipe comes from the VICTORY and FADE_OUT events.
- Pulls are numbered within a duty.

## Bugs, suggestions and contributing

[Open an issue](https://github.com/Originaljsx/xivrecorder/issues). Pull requests are welcome too.

## Acknowledgements

The CC Stats pages are based on [PvpStats](https://github.com/wrath16/PvpStats) by wrath16 (MIT).

XIV Recorder started as a fork of Warcraft Recorder by aza547, adapted for FFXIV with
permission. Thank you to its author and contributors. Recording is done by
[OBS](https://obsproject.com/) through [noobs](https://www.npmjs.com/package/noobs).
