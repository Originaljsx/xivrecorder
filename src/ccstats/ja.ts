/** Names of actions and statuses come from the game's files, not from here. */
const ja: Record<string, string> = {
  // Jobs, arenas and ranks
  Paladin: 'ナイト',
  Warrior: '戦士',
  'Dark Knight': '暗黒騎士',
  Gunbreaker: 'ガンブレイカー',
  'White Mage': '白魔道士',
  Scholar: '学者',
  Astrologian: '占星術師',
  Sage: '賢者',
  Monk: 'モンク',
  Dragoon: '竜騎士',
  Ninja: '忍者',
  Samurai: '侍',
  Reaper: 'リーパー',
  Viper: 'ヴァイパー',
  Bard: '吟遊詩人',
  Machinist: '機工士',
  Dancer: '踊り子',
  'Black Mage': '黒魔道士',
  Summoner: '召喚士',
  'Red Mage': '赤魔道士',
  Pictomancer: 'ピクトマンサー',
  TANK: 'タンク',
  HEALER: 'ヒーラー',
  MELEE: '近接',
  RANGED: 'レンジ',
  CASTER: 'キャスター',
  'The Palaistra': 'パライストラ',
  'The Volcanic Heart': 'ヴォルカニック・ハート',
  'Cloud Nine': 'クラウドナイン',
  'Clockwork Castletown': '東方絡繰御殿',
  'The Red Sands': 'レッド・サンズ',
  'Bayside Battleground': 'ベイサイド・バトルグラウンド',
  'Archeia Harmonias': 'ハルモニア戦争図書館',
  Bronze: 'ブロンズ',
  Silver: 'シルバー',
  Gold: 'ゴールド',
  Platinum: 'プラチナ',
  Diamond: 'ダイヤモンド',
  Crystal: 'クリスタル',
  Omega: 'オメガ',
  Ultima: 'アルテマ',
  Astra: 'アストラ',
  Umbra: 'アンブラ',
  'Team {0}': '{0}チーム',

  // Pages
  'Crystalline Conflict Tracker': 'クリスタルコンフリクト 戦績',
  'Loading...': '読み込み中...',
  Matches: '試合',
  Summary: '概要',
  Records: '記録',
  Jobs: 'ジョブ',
  Players: 'プレイヤー',
  Credit: 'クレジット',
  'Reset to defaults': '初期設定に戻す',

  // Filters
  Queue: '種別',
  Arena: 'ステージ',
  Time: '期間',
  'Local Player': '自分',
  Job: 'ジョブ',
  Player: 'プレイヤー',
  Result: '結果',
  Duration: '試合時間',
  Tags: 'タグ',
  Other: 'その他',
  'Select All': 'すべて選択',
  Casual: 'カジュアルマッチ',
  Ranked: 'ランクマッチ',
  Custom: 'カスタムマッチ',
  Unknown: '不明',
  All: 'すべて',
  Any: 'すべて',
  'All Jobs': 'すべてのジョブ',
  'Any Job': 'すべてのジョブ',
  'Any Side': '敵味方すべて',
  Teammate: '味方',
  Opponent: '敵',
  'Past 24 hours': '過去24時間',
  'Past 7 days': '過去7日間',
  'This month': '今月',
  'Last month': '先月',
  'This year': '今年',
  'Last year': '去年',
  'All-time': '全期間',
  Win: '勝利',
  Loss: '敗北',
  AND: 'すべて含む',
  OR: 'いずれかを含む',
  NAND: 'すべては含まない',
  NOR: 'どれも含まない',
  'Partial matches': '部分一致',
  'Ranked Tier': 'ランク帯',
  'Ranked match tier is determined by the highest ranked player in each match.':
    '試合のランク帯は、参加者の中で最も高いランクで決まります。',
  to: '～',
  None: 'なし',
  'By ranked season': 'ランクマッチのシーズン',
  'By expansion': '拡張パッケージ',
  'By patch': 'パッチ',
  BEFORE: 'より前',
  SINCE: '以降',
  DURING: '期間中',
  AFTER: 'より後',
  'Start:': '開始:',
  'End:': '終了:',
  Reset: 'リセット',
  Misc: 'その他',
  'Include spectated matches': '観戦した試合を含める',
  'Recorded matches only': '録画した試合のみ',
  'Recorded by XIV Recorder': 'XIV Recorderで録画済み',
  'Watch recording': '録画を見る',
  'Watch video': '動画を見る',
  'Jump the recording to this moment and get this window out of the way. Expand it again from its title bar; the replay stays where you left it.':
    '録画をこの場面に移動し、このウィンドウをたたみます。タイトルバーから元に戻せて、リプレイの位置もそのままです。',
  'Sync video': '動画を合わせる',
  'Jump the recording to this moment, keeping this window open':
    'このウィンドウを開いたまま、録画をこの場面に移動します',
  'From video': '動画から',
  'Jump the replay to where the recording is now':
    'リプレイを録画の今の場面に移動します',
  'Click to jump to this moment in the recording':
    'クリックで録画のこの場面に移動',
  'Choose the log folder of ACT or IINACT in the settings.':
    '設定でACTまたはIINACTのログフォルダを選んでください。',
  'Current player only': '今のキャラクターのみ',
  'Enter player name and world': 'プレイヤー名とワールド',
  'Favorites Only': 'お気に入りのみ',
  "Comma-separate multiple tags.\n'AND' will include matches that have all tags.\n'OR' will include matches that have at least one tag.\n'NAND' will include matches that don't have all tags.\n'NOR' will include matches that don't have any of the listed tags.":
    'タグはコンマで区切ります。',
  'Enter tags...': 'タグを入力...',
  'Show filters': 'フィルターを表示',
  'Hide filters': 'フィルターを隠す',

  // Match list
  'Start Time': '開始時刻',
  RankAfter: '試合後のランク',
  'Copy CSV to clipboard': 'CSVをクリップボードにコピー',
  'Previous {0}': '前の{0}件',
  'Next {0}': '次の{0}件',
  'Close all open match windows': '開いている試合をすべて閉じる',
  'Set tags': 'タグを設定',
  Favorite: 'お気に入り',
  'Favorite match': 'お気に入り',
  Append: '追加',
  Remove: '削除',
  Overwrite: '上書き',
  'Comma-separate tags. Hit enter to save and close.':
    'タグはコンマで区切ります。Enterキーで保存します。',
  "Comma-separate tags. Hit enter to save and close.\n\n'Append' will add all listed tags (if not present) to all matches.\n'Remove' will remove all listed tags (if present) from all matches.\n'Overwrite' will overwrite all tags on all matches with the listed tags.":
    'タグはコンマで区切ります。Enterキーで保存します。\n\n一覧にあるすべての試合のタグを変更します。',
  WIN: '勝利',
  LOSS: '敗北',
  UNKNOWN: '不明',

  // Match window
  'Match Details': '試合の詳細',
  Expand: '開く',
  'Collapse (keeps your place)': 'たたむ(表示位置はそのまま)',
  'Post game statistics unavailable.': '試合結果のデータがありません。',
  'Scores are added up from the log and can be slightly off.':
    'スコアはログから集計しているため、わずかな誤差が出ることがあります。',
  'Reading matches from the logs: {0} left':
    'ログから試合を読み込み中: 残り{0}試合',
  "Matches left out because the log doesn't say who won: {0}":
    'ログから勝敗が分からないため表示されない試合: {0}',
  "This log doesn't have the crystal's position, so it isn't shown.":
    'このログにはクリスタルの位置が記録されていないため、表示できません。',
  Scoreboard: 'スコアボード',
  Timeline: 'タイムライン',
  Graphs: 'グラフ',
  Actions: 'アクション',
  Replay: 'リプレイ',

  // Summary
  Wins: '勝利',
  Losses: '敗北',
  'Win Diff.': '勝敗差',
  'Win Rate': '勝率',
  Role: 'ロール',
  'Favored\nJob': 'よく使う\nジョブ',
  'Average Performance': '平均成績',
  '1st row: average per match.\n2nd row: average per minute.\n3rd row: median team contribution per match.':
    '1行目: 1試合あたりの平均\n2行目: 1分あたりの平均\n3行目: 試合ごとのチーム内の割合(中央値)',
  KDA: 'KDA',
  'Kill Participation Rate': 'キル関与率',
  'No matches for given filters.': '条件に合う試合がありません。',
  'Average match length': '平均試合時間',
  'Jobs Played': '使用ジョブ',
  Arenas: 'ステージ',
  "Teammates' Jobs Played": '味方のジョブ',
  "Opponents' Jobs Played": '敵のジョブ',
  'Top Teammates': 'よく組む味方',
  'Top Opponents': 'よく当たる敵',

  // Scores
  Name: '名前',
  'Home World': 'ホームワールド',
  Kills: 'キル',
  Deaths: 'デス',
  Assists: 'アシスト',
  'Kills/Assists': 'キル/アシスト',
  'Damage Dealt': '与ダメージ',
  'Damage Taken': '被ダメージ',
  'HP Restored': 'HP回復量',
  'Time on Crystal': 'クリスタル搬送時間',
  'Damage\nDealt': '与\nダメージ',
  'Damage\nTaken': '被\nダメージ',
  'HP\nRestored': 'HP\n回復量',
  'Time on\nCrystal': 'クリスタル\n搬送時間',
  'Effective HP\nRestored': '有効\nHP回復量',
  'Total\nShielding': 'バリア\n付与量',
  'Effective\nShielding': '有効\nバリア量',
  'Damage\nMitigated': 'ダメージ\n軽減量',
  'Healing\nReduced': '回復\n阻害量',
  'Damage Dealt\nper Kill/Assist': '与ダメージ\nキル/アシスト毎',
  'Damage Dealt\nper Life': '与ダメージ\n1デス毎',
  'Damage Taken\nper Life': '被ダメージ\n1デス毎',
  'HP Restored\nper Life': 'HP回復量\n1デス毎',
  'KDA\nRatio': 'KDA',
  'Total Shielding': 'バリア付与量',
  'Effective Shielding': '有効バリア量',

  // Scoreboard
  'Show team contributions': 'チーム内の割合を表示',
  'Show team totals': 'チーム合計を表示',
  'Guard in mitigated': '軽減量に防御を含める',
  'Amplification in Damage Dealt': '与ダメージ上昇分を含める',
  'Include damage to shields': 'バリアへのダメージを含める',
  'Recuperate in HP Restored': 'HP回復量に快気を含める',
  Advanced: '詳細',
  'Right-click table header to show and hide columns including extra metrics.':
    '表の見出しを右クリックすると、列の表示を切り替えられます。',
  'Includes damage prevented by Guard, which every job has.':
    '全ジョブ共通の「防御」で防いだダメージを含めます。',
  'Own damage': '自分のダメージ',
  'Absorbed by enemy shields': '敵のバリアに吸収された分',
  "Added to other players' damage": '他プレイヤーのダメージ上昇分',
  '{0} absorbed of {1} given': '付与{1}のうち{0}を吸収',
  "Adds the extra damage other players dealt because of this player's buffs and debuffs, like Toxikon, Chain Stratagem, Embolden or Frontline March.\n\nIt isn't removed from the players who dealt it, and team totals stay the same. Direct hits only, no damage over time.\n\nHover Damage Dealt for a breakdown.":
    'トキシコン、連環計、エンボルデン、進撃のマーチなど、このプレイヤーの強化・弱体効果で増えた他プレイヤーのダメージを加えます。\n\n与えた本人のダメージからは引かれず、チーム合計も変わりません。直接攻撃のみで、継続ダメージは含みません。\n\n与ダメージにカーソルを合わせると内訳が出ます。',
  'Adds the damage enemy shields absorbed, which the game leaves out. Team totals include it too.\n\nEstimated from the shield gauge, which the game only gives as a whole percent of max HP.\n\nHover Damage Dealt for a breakdown.':
    'ゲームの結果に含まれない、敵のバリアに吸収されたダメージを加えます。チーム合計にも含まれます。\n\nバリアの量は最大HPの1％単位でしか分からないため、推定値です。\n\n与ダメージにカーソルを合わせると内訳が出ます。',
  'All barriers the player cast on anyone, including unused ones.\n\nEstimated from the shield gauge, which the game only gives as a whole percent of max HP. A single barrier can be off by a few hundred HP.':
    'このプレイヤーが付与したすべてのバリアの量です。使われなかった分も含みます。\n\nバリアの量は最大HPの1％単位でしか分からないため、推定値です。1回あたり数百の誤差が出ることがあります。',
  "Damage prevented by the player's damage reductions, such as Guard, Chiten, Phalanx on the party or Horrid Roar on an enemy.\n\nCalculated per hit from the damage that got through. Hits nullified by Mesotes or Hallowed Ground count as that action's usual damage. Direct hits only, no damage over time.":
    '防御、必殺剣・地天、味方へのファランクス、敵へのホリッドロアなど、このプレイヤーの軽減効果で防いだダメージです。\n\n実際に受けたダメージから1ヒットごとに計算しています。メソテースやインビンシブルで無効化した攻撃は、そのアクションの通常のダメージとして数えます。直接攻撃のみで、継続ダメージは含みません。',
  "Enemy healing cut by the player's Sole Survivor (Plunge), Biolytic (Biolysis) and Clawed Muse, 15% each.\n\nCalculated from each heal that landed on an affected player, overhealing included. Standard-issue Elixir and heals that come from damage dealt aren't reduced, so they don't count.":
    'ソウルサバイバー(プランジカット)、蠱毒(蠱毒法)、イマジンクローで減らした敵の回復量です。それぞれ15％減らします。\n\n効果中のプレイヤーへの回復ごとに計算し、オーバーヒールも含みます。軍用エリクサーと、与えたダメージに応じた回復は減らないため数えません。',
  'Damage absorbed by barriers the player cast on anyone.':
    'このプレイヤーのバリアが吸収したダメージです。',

  // Jobs and Players
  Teammates: '味方',
  Opponents: '敵',
  'Min. matches': '最低試合数',
  'Search...': '検索...',
  Your: '自分',
  Total: '合計',
  Instances: '回数',
  'Per Match': '1試合平均',
  'Per Min': '1分平均',
  'Median {0}\nContrib.': '{0}\nチーム内割合',
  'Damage Dealt\nPer Kill/Assist': '与ダメージ\nキル/アシスト毎',
  'Damage Dealt\nPer Life': '与ダメージ\n1デス毎',
  'Damage Taken\nPer Life': '被ダメージ\n1デス毎',
  'HP Restored\nPer Life': 'HP回復量\n1デス毎',
  'Kill\nParticipation': 'キル\n関与率',

  // Records
  'Most kills': '最多キル',
  'Most deaths': '最多デス',
  'Most assists': '最多アシスト',
  'Most damage dealt': '最大与ダメージ',
  'Most damage taken': '最大被ダメージ',
  'Most HP restored': '最大HP回復量',
  'Longest time on crystal': '最長クリスタル搬送時間',
  '{0} per min': '{0}(1分あたり)',
  'Longest win streak': '最多連勝',
  'Longest loss streak': '最多連敗',
  'Longest match': '最長試合',
  'Shortest match': '最短試合',
  'Highest loser progress': '敗者の最高進行度',
  'Lowest winner progress': '勝者の最低進行度',
  'Highest team kill advantage': '最大キル差(味方優勢)',
  'Lowest team kill advantage': '最大キル差(敵優勢)',

  // Settings
  'PvP Tracker Settings': 'PvP Trackerの設定',
  Interface: '表示',
  'Player Links': 'プレイヤーの紐付け',
  General: '全般',
  'Column styles': '列の幅',
  Stretch: '自動',
  Fixed: '固定',
  'Tracker Window': '一覧ウィンドウ',
  'Filter child height': 'フィルターの高さ',
  'Color scale stat values': '数値を高低で色分けする',
  'Match Details Window': '試合の詳細ウィンドウ',
  'Show background image': '背景画像を表示',
  'Always show player team on left': '自分のチームを常に左に表示',
  'Anchor team stats': 'チーム合計を固定',
  'Team stat rows will not be affected by sorting.':
    '並べ替えてもチーム合計の行は動きません。',
  'Team row alpha': 'チーム行の濃さ',
  'Player row alpha': 'プレイヤー行の濃さ',
  Colors: '色',
  Headers: '見出し',
  Favorites: 'お気に入り',
  Draws: '引き分け',
  'Player Team': '自分のチーム',
  'Enemy Team': '敵のチーム',
  Tank: 'タンク',
  Healer: 'ヒーラー',
  Melee: '近接',
  Ranged: '遠隔物理',
  Caster: '遠隔魔法',
  'High stat': '高い数値',
  'Low stat': '低い数値',
  'Player row text': 'プレイヤー行の文字',
  'Team row text': 'チーム行の文字',
  'Reset to Defaults': '初期設定に戻す',
  'Revert Changes': '変更を取り消す',
  'Colors will lock in after this window is closed.':
    'このウィンドウを閉じると色が確定します。',
  'Enable player linking': 'プレイヤーの紐付けを使う',
  'Enable combining of player stats with different aliases linked with the same unique character or player.':
    '同じキャラクターやプレイヤーに紐付けた別の名前の成績をまとめます。',
  'Enable manual linking': '手動の紐付けを使う',
  'Use the manual tab to create player links by hand, such as for your own name changes or known alt characters.\n\nEnter format as <player name> <home world>':
    '名前を変えたときやサブキャラクターなどを、手動で紐付けられます。\n\n「プレイヤー名 ホームワールド」の形で入力してください。',
  'Enter main player': 'メインのプレイヤー',
  'Enter linked player': '紐付けるプレイヤー',
  IS: '同じ',
  'IS NOT': '別人',
  'Add Link': '紐付けを追加',
  Save: '保存',
  'Saved!': '保存しました',
  Cancel: 'キャンセル',

  // Graphs
  'No ranked matches for given filters.':
    '条件に合うランクマッチがありません。',
  'UTC Time': '時刻(UTC)',
  'Match Time': '試合時間',
  Progress: '進行度',
  Checkpoint: 'チェックポイント',
  Overtime: '延長戦',
  'Crystal Position': 'クリスタルの位置',

  // Actions
  Source: '使用者',
  'Combine related actions': '関連するアクションをまとめる',
  'No actions by actor.': 'アクションがありません。',
  'Action/Status': 'アクション/ステータス',
  Casts: '使用回数',
  'Total\nHits': '合計\nヒット数',
  'Average\nHits': '平均\nヒット数',
  'Total\nDamage': '合計\nダメージ',
  'Average\nDamage': '平均\nダメージ',
  'Total\nHeal': '合計\n回復量',
  'Average\nHeal': '平均\n回復量',
  'Status\nHits': '効果\n付与数',
  'Status\nRate': '効果\n付与率',
  Ability: 'アビリティ',
  Uses: '使用回数',
  Wasted: '無駄',
  'Absorbed\nper Use': '1回の\n吸収量',
  'Absorbed\nper Guard': '防御1回の\n軽減量',
  "The Warden's Paean: didn't remove or block anything.\nRadiant Aegis: the barrier ran out before it was used up.":
    '時神のピーアン: 弱体効果を解除も無効化もしなかった回数です。\n守りの光: バリアを使い切る前に効果が切れた回数です。',
  'Radiant Aegis: average damage absorbed by the barrier, without the 25% damage reduction.':
    '守りの光: バリアが吸収したダメージの平均です。25％の軽減分は含みません。',
  'Medicine Kits': 'メディカルキット',
  'Medicine Kit': 'メディカルキット',
  '{0} Combo': '{0}コンボ',
  Setsugekka: '雪月花',
  Namikiri: '波切',
  "Uncoiled Serpent's Tail": '飛蛇連尾撃・乱尾撃',
  "Serpent's Legacy": '祖霊の蛇',
  'Living Portrait': 'モーグリストリーム/マディーンレトリビューション',

  // Timeline
  'Reading the log...': 'ログを読み込み中...',
  'Timeline incomplete due to duty joined in progress.':
    '途中参加のため、タイムラインは不完全です。',
  Filters: 'フィルター',
  'Search for players and actions...': 'プレイヤーやアクションを検索...',
  'Comma separate multiple phrases.': '複数の語句はコンマで区切ります。',
  'Show this moment in the replay': 'この場面をリプレイで見る',
  'No events match these filters.': '条件に合うイベントがありません。',
  'Back to {0}': '{0}に戻る',
  'Action timing': 'アクションの時点',
  'Affects the ordering of action events and which character snapshots are shown on hover.':
    'アクションの並び順と、カーソルを合わせたときに表示する状態が変わります。',
  'On Cast': '使用時',
  'On Impact': '命中時',
  'MP and Guard': 'MPと防御',
  Knockouts: '戦闘不能',
  'Limit Breaks': 'リミットブレイク',
  'Map Events': '試合の進行',
  'Limit Break Uses': 'リミットブレイクの使用',
  'Limit Break Affected': 'リミットブレイクの対象',
  Defensives: '防御アクション',
  'Crowd Control': '行動妨害',
  'Bind and Heavy': 'バインドとヘヴィ',
  'Any action that landed a bind or heavy on an enemy.':
    '敵にバインドかヘヴィを与えたアクション。',
  'Guard and Purify': '防御と浄化',
  'Guard Cracks': '防御の弱体化',
  Amplifications: '与ダメージ上昇',
  Vulnerabilities: '被ダメージ上昇',
  'Arena Events': 'ステージのギミック',
  'The match has ended...': '試合が終了しました...',
  '{0} is victorious!': '{0}の勝利！',
  'Overtime has started.': '延長戦が始まりました。',
  'The crystal has been unchained.': 'クリスタルが動かせるようになりました。',
  '{0} has breached the checkpoint.': '{0}がチェックポイントを突破しました。',
  'Igneous matter spews forth!': '噴火が始まった！',
  'The winds whip and churn!': '乱気流が発生した！',
  'The pneumatic parade is underway!': 'からくりの行進が始まった！',
  'The desert heat intensifies!': '灼熱波が発生した！',

  // Sentences about players
  '{0} knocked out {1}': '{0} が {1} を倒した',
  'A gentle breeze somehow knocked out {0}': '{0} はそよ風に倒された',
  '{0} cast {1}': '{0} が {1} を発動',
  '{0} cast {1} on {2}': '{0} が {2} に {1} を発動',
  '{0} used {1}': '{0} が {1} を使用',
  '{0} used {1} on {2}': '{0} が {2} に {1} を使用',
  '{0} ghosted {1}...': '{0} の {1} は不発...',
  '{0} ghosted {1} on {2}...': '{0} の {2} への {1} は不発...',
  '{0} picked up {1}': '{0} が {1} を取得',
  'Guard cracked': '防御を弱体化',
  '+{0}% damage taken': '被ダメージ+{0}％',
  '+{0}% damage dealt': '与ダメージ+{0}％',
  'Guard was ready.': '防御を使えました。',
  'Guard was on cooldown: {0}s left (used {1}s before the knockout).':
    '防御はリキャスト中でした。残り{0}秒(戦闘不能の{1}秒前に使用)。',

  // Arena events
  Eruption: '噴火',
  'The volcano erupts: bomb cores are falling.':
    '火山が噴火し、ボムが降ってくる。',
  'Update Available': 'アップデートがあります',
  'Version {0} is ready to install.': 'バージョン {0} をインストールできます。',
  'Install Now': '今すぐインストール',
  'Remind Me Later': '後で',
  'Other folder': '他のフォルダー',
  'Network logs': 'ネットワークログ',
  'Where matches are read from. ACT needs the FFXIV plugin. Pick another folder if you moved the logs.':
    '試合を読み込む場所です。ACTにはFFXIVプラグインが必要です。ログの保存先を変えた場合は、そのフォルダーを指定してください。',
  'A tactical crystal': 'クリスタル',
  'A bomb core': 'ボムの魂',
  'A turbulence': '乱気流',
  'A clockwork yojimbo': 'からくり用心棒',
  'A clockwork onmyoji': 'からくり陰陽師',
  'A trick floor': 'どんでん返し',
  'A sabotender': 'サボテンダー',
  'A Red Sands antlion': 'アントリオン',
  'An acutender': 'アキュテンダー',
  'A geyser': '間欠泉',
  'Bomb Core': 'ボムの魂',
  'A bomb core was picked up.': 'ボムの魂が拾われた。',
  '{0} picked up a bomb core (Hardcore x{1}).':
    '{0} がボムの魂を拾った({1}スタック)。',
  'Black Chocobo Feathers': '黒チョコボの羽根',
  'Black chocobo feathers appear: turbulence in 20s.':
    '黒チョコボの羽根が出現。20秒後に乱気流。',
  'Turbulence: nobody caught a feather.': '乱気流: 誰も羽根に乗らなかった。',
  'Turbulence: {0} caught a feather.': '乱気流: {0} が羽根に乗った。',
  'Pneumatic Parade': 'からくりの行進',
  'The pneumatic parade begins.': 'からくりの行進が始まった。',
  'Clockwork Yojimbo': 'からくり用心棒',
  'The clockwork yojimbo struck.': 'からくり用心棒が斬りつけた。',
  'Clockwork Onmyoji': 'からくり陰陽師',
  'The clockwork onmyoji gazed.': 'からくり陰陽師がにらんだ。',
  'A heat wave begins: geysers at the sandpits for 40s.':
    '灼熱波が発生。流砂から40秒間、間欠泉が噴き出す。',
  'Red Sands Antlion': 'アントリオン',
  'An antlion rose from the sandpit and caught nobody.':
    'アントリオンが流砂から現れたが、誰も捕まらなかった。',
  Sabotender: 'サボテンダー',
  "A sabotender's 100,000 Needles hit nobody.":
    'サボテンダーの針十万本は誰にも当たらなかった。',
  "A sabotender's 100,000 Needles hit {0} for {1} each.":
    'サボテンダーの針十万本が {0} に命中(1人{1})。',
  Acutender: '鍼治療のサボテンダー',
  'An acutender shielded nobody.':
    '鍼治療のサボテンダーのバリアは誰にも付かなかった。',
  'Trick Floor': 'どんでん返し',
  'A trick floor flipped.': 'どんでん返しが作動した。',

  // Notes
  'Average damage prevented by each Guard, including unused ones.\n\nCalculated per hit from the damage that got through. Direct hits only, no damage over time.':
    '防御1回で防いだダメージの平均です。攻撃を受けなかった防御も含みます。\n\n実際に受けたダメージから1ヒットごとに計算しています。直接攻撃のみで、継続ダメージは含みません。',
  "Defensive cooldowns: Guardian, the Warden's Paean, Heart of Corundum, Chiten and so on.":
    'ガーディアン、時神のピーアン、ハート・オブ・コランダム、必殺剣・地天などの防御アクション。',
  'Any action that landed a stun, silence, deep freeze, transformation, knockback or draw-in on an enemy.':
    '敵にスタン、沈黙、氷結、変身、ノックバック、引き寄せを与えたアクション。',
  'Shield Smite or Chain Stratagem used on an enemy in Guard, which halves what the Guard takes off.':
    '防御中の敵にシールドスマイトか連環計を使い、防御の軽減効果を半減させた場面。',
  'Actions that raise the damage allies deal, and who got it: Expedient, Embolden, Saber Dance, Dance of the Dawn and Star Prism.':
    '味方の与ダメージを上げるアクションと、その対象。疾風怒濤の計、エンボルデン、剣の舞い、暁の舞い、スタープリズムです。',
  'Any action that landed a debuff raising the damage an enemy takes: Shield Smite, Onslaught, Chain Stratagem, Toxikon, Dokumori and so on.':
    'シールドスマイト、オンスロート、連環計、トキシコン、毒盛の術など、敵の被ダメージを上げたアクション。',
  'Adds shielding, effective HP restored and damage mitigated, with extra options. Right-click the table header to also show healing reduced.':
    'バリア、有効HP回復量、ダメージ軽減量とその設定を追加します。回復阻害量は表の見出しを右クリックすると表示できます。',
  "The arena's own events: eruptions and bomb cores picked up on the Volcanic Heart, turbulence on Cloud Nine, the pneumatic parade on the Clockwork Castletown, and heat waves and sandpit creatures on the Red Sands.":
    'ステージごとのギミック。ヴォルカニック・ハートの噴火とボム、クラウドナインの乱気流、東方絡繰御殿のからくり、レッド・サンズの灼熱波と流砂の魔物です。',
  'The clockwork yojimbo cut {0}.': 'からくり用心棒が {0} を斬った。',
  'The clockwork onmyoji shrank {0}.': 'からくり陰陽師が {0} を小さくした。',
  'An antlion devoured {0}.': 'アントリオンが {0} を捕食した。',
  'An acutender shielded {0}.': '鍼治療のサボテンダーが {0} にバリアを付けた。',
  'A trick floor flipped under {0}.': '{0} の足元でどんでん返しが作動した。',
  'A medicine kit picked up off the ground.': '拾われたメディカルキット。',
  "Show each player's MP and Guard availability when they were knocked out.":
    '戦闘不能になったときのMPと、防御を使えたかどうかを表示します。',
  'A special map event has occurred.': 'ステージのギミックが発生しました。',
  'MP when knocked out: {0} / 10000.': '戦闘不能時のMP: {0} / 10000',
  "A sabotender's 100,000 Needles hit {0}.":
    'サボテンダーの針十万本が {0} に命中。',
  'This is calculated from discrepancies from the scoreboard and will includes DoTs, HoTs, actions that land after the scoreboard calculates, sources of damage/healing that the server does not tell the client about and data missing from incomplete match recordings.\n\nRESEARCH NOTES: \n* Sacred Claim heals are attributed to the targeted players on the scoreboard. \n* HoTs and DoTs will only be counted if the source player is alive. \n* Medkits are not counted.\n* Sole Survivor is not counted. Also will count twice per proc for HP and MP gain.\n* Everlasting Flight heal will not have a source if the SMN dies before it expires.':
    'スコアボードとの差から計算しています。継続ダメージ、継続回復、スコアの集計後に当たったアクション、サーバーから通知されないダメージや回復、途中までしか記録されていない試合の不足分が含まれます。\n\n調査メモ:\n* セイクレッドクレイムの回復は、スコアボードでは対象のプレイヤーの分になります。\n* 継続回復と継続ダメージは、使用者が生きている間だけ数えられます。\n* メディカルキットは数えられません。\n* ソウルサバイバーは数えられません。また、HPとMPの回復は発動ごとに2回数えられます。\n* 不死鳥の翼の回復は、召喚士が効果中に倒されると使用者が分からなくなります。',
  'Total\nMP Drain': '合計\nMP減少量',
  'Average\nMP Drain': '平均\nMP減少量',
  'Total\nMP Gain': '合計\nMP回復量',
  'Average\nMP Gain': '平均\nMP回復量',
  '{0} WINS': '{0}の勝利',
  Settings: '設定',
  'Records marked with an asterisk (*) not all matches are eligible for.':
    '*の付いた記録は、一部の試合が対象外です。',
  Spectated: '観戦',
  'Spectated Matches': '観戦した試合',
  '({0}x, {1} of {2} each)': '({0}回、1回あたり{2}のうち{1})',
  '{0} of {1}': '{1}のうち{0}',
  'Barriers absorbed {0} damage for this player.':
    'このプレイヤーが受けたダメージのうち、{0}をバリアが吸収しました。',
  'Includes healing from Recuperate and Standard-issue Elixir, which every job has.\n\nHover HP Restored for a breakdown.':
    '全ジョブ共通の「快気」と「軍用エリクサー」の回復を含めます。\n\nHP回復量にカーソルを合わせると内訳が出ます。',
  'HP Restored minus overhealing.\n\nBased on the HP your client had for the target when the heal landed, so it can be off by a few percent.':
    'HP回復量からオーバーヒールを除いた値です。\n\n回復した時点で自分のゲームに表示されていた対象のHPから計算するため、数％の誤差が出ることがあります。',
  'Including stats for:': '集計に含まれる名前:',
  'Right-click table header for column options.':
    '表の見出しを右クリックすると、列の表示を切り替えられます。',
  'Inherit from player filter': 'プレイヤーのフィルターに合わせる',
  'Will only include stats for players who match all conditions of the player filter.':
    'プレイヤーのフィルターの条件をすべて満たすプレイヤーだけを集計します。',
  'Include stats from:': '集計対象:',
  'Comma separate multiple players.': '複数のプレイヤーはコンマで区切ります。',
  'Total players:   {0}': 'プレイヤー数: {0}',

  // Replay
  Play: '再生',
  Pause: '一時停止',
  'Scroll to zoom, drag to move.':
    'スクロールで拡大・縮小、ドラッグで移動します。',
  "2D shows the arena from above. Simple 2D shows the game's map.":
    '2Dはステージを真上から、シンプル2Dはゲームのマップを表示します。',
  'Keep the selected player in the middle. Click a player on the map or in the list to select them.':
    '選んだプレイヤーを中央に表示し続けます。マップか一覧のプレイヤーをクリックすると選べます。',
  'Left the match.': '途中退出しました。',
  'Knocked out.': '戦闘不能です。',
  'Ready.': '使用できます。',
  '{0}s left.': '残り{0}秒。',
  '{0} knocked out by {1}': '{0} が {1} に倒された',
  '{0} knocked out': '{0} が倒された',
  'No replay for this match.': 'この試合のリプレイはありません。',
  'Loading the arena...': 'ステージを読み込み中...',
  'Simple 2D': 'シンプル2D',
  'Reset view': '視点をリセット',
  Names: '名前',
  LBs: 'LB',
  Abilities: 'アビリティ',
  Events: 'ギミック',
  'Buffs and CC': '強化・行動妨害',
  Marks: 'マーカー',
  'Amps and vulns': '与/被ダメージ上昇',
  'Last action': '直前のアクション',
  Kits: 'キット',
  Kit: 'キット',
  Follow: '追従',
  'Game arena': 'ゲームのステージ',
  'Hide roof': '屋根を隠す',
  'The circles of Mesotes and Advent of Chocobastion, with the seconds left. Also the animations of the other limit breaks.':
    'メソテースとウォール・オブ・ファットの範囲と残り秒数。ほかのリミットブレイクの演出も表示します。',
  'The circles of Seraph, Bishop Autoturret, Doton and Salted Earth, with the seconds left.':
    'セラフィム、オートタレット・ビショップ、土遁の術、ソルトアースの範囲と残り秒数。',
  "The arena's events: bombs and the orbs they leave, feathers, tornadoes and green orbs, the clockwork yojimbo and onmyoji and Kageyama's gold, geysers and sandpit creatures. A number is the seconds until it goes off.":
    'ステージのギミック。ボムとその魂、羽根、竜巻と緑の玉、からくり用心棒と陰陽師、小判、間欠泉と流砂の魔物です。数字は発動までの秒数です。',
  "Guard, Chiten, Snake Scales, Mesotes and Lype from the sage's limit break, the Warden's Paean and Warden's Grace, Resilience from Purify, the paladin's and dark knight's invulnerability, Death Link from the ninja's limit break, and crowd control, with the seconds left.":
    '防御、必殺剣・地天、蛇鱗術、賢者のLBのメソテースとリュペー、時神のピーアンと時神の護り、浄化の活性、ナイトと暗黒騎士の無敵、忍者のLBの死の連鎖、行動妨害と、その残り秒数。',
  "Target marks, like Attack 1. Only your team's, since the game doesn't show you the enemy's.":
    '「攻撃1」などのターゲットマーカー。敵チームのものはゲームで見えないため、味方チームの分だけです。',
  'Everything that makes a player deal or take more damage, such as Embolden, Celestial River, Chain Stratagem and Kuzushi, with the seconds left.':
    'エンボルデン、星河一天、連環計、崩しなど、与ダメージや被ダメージを上げる効果と残り秒数。',
  'The last action each player used, right of their HP bar.':
    '各プレイヤーが最後に使ったアクション。HPバーの右に表示します。',
  'Medicine kits. One shows while it is on the ground, and counts down 30s after someone takes it.':
    'メディカルキット。落ちている間は表示され、拾われると30秒のカウントダウンになります。',
  OVERTIME: '延長戦',
  KO: '戦闘不能',
  Left: '退出',
  'Medicine kit': 'メディカルキット',
  'Nobody took this one.': '誰も拾っていません。',
  'Launch {0}s': '乱気流 {0}秒',
  'Tornadoes {0}s': '竜巻 {0}秒',

  // Limit breaks and abilities in the replay
  Chocobastion: 'ウォール・オブ・ファット',
  Seraph: 'セラフィム',
  Bishop: 'ビショップ',

  // Tooltips in the replay: abilities from the Japanese job guide
  'Acutender\nUnleashes Therapeutic Needles upon all players in range, granting them a barrier effect. As the needles are split between affected players, the strength of the barrier granted to each player will change accordingly.':
    '鍼治療のサボテンダー\n範囲内の全員に針治療を行い、バリアを付与する。針は範囲内の人数で分け合うため、バリア量は人数によって変わる。',
  'Afflicted enemies are unable to act of their own free will.':
    '恐怖で行動できなくなり、勝手に動いてしまう。',
  'Bishop Autoturret\nDeploys an area of effect battle turret which will deliver auto-attacks to enemies within range with a potency of 8,000.\nAdditional Effect: Creates a barrier that absorbs damage equivalent to a heal of 8,000 potency':
    'オートタレット・ビショップ\n継続的に周囲の敵に範囲魔法攻撃を実行する。\n威力：8000\n追加効果：周囲のパーティメンバーに一定量のダメージを防ぐバリアを張る。\nバリア量：8000',
  'Black chocobo feather\nGrants players the following:\nA soft landing, nullifying the typical damage taken from turbulence.\nAn effect increasing attack speed and movement speed for a short time.\nA boost to the limit gauge.':
    '黒チョコボの羽根\n取ると安全に着地でき、乱気流の落下ダメージを受けない。\nさらに短時間攻撃速度と移動速度が上昇し、リミットゲージが増える。',
  'Bomb core\nGrants those who acquire it the following:\nAn effect increasing damage dealt for a short time. Stacks up to 10 times.\nA boost to the limit gauge.':
    'ボムの魂\n取ると短時間与ダメージが上昇し(最大10スタック)、リミットゲージが増える。',
  'Celestial River\nIncreases damage dealt and healing potency of self and nearby party members by 30%, while reducing damage dealt by nearby enemies by 30%.\nEffect is reduced by 10% every 5 seconds.':
    '星河一天\n自身と周囲のパーティメンバーの与ダメージと回復効果を30％上昇させ、さらに自身の周囲の敵の与ダメージを30％減少させる。\nこれらの効果は、5秒ごとに10％ずつ低下する。',
  'Chocobastion\nReduces damage taken by 25% while increasing HP recovered by healing actions by 25% for self and all party members within the area.':
    'ウォール・オブ・ファット\n範囲内にいる自身およびパーティメンバーの被ダメージを25％軽減し、受けるＨＰ回復効果を25％上昇させる。',
  'Clockwork Onmyoji\nThose unfortunate enough to meet its gaze will be greatly shrunk in size and suffer the following effects:\nSlower movement and lower inflicted damage.\nIncreased damage taken.':
    'からくり陰陽師\n視線を受けたプレイヤーは小さくなり、与ダメージと移動速度が低下し、被ダメージが上昇する。',
  'Clockwork Yojimbo\nObliterates its surroundings with strong physical damage upon arriving in the vicinity of the centerpoint, checkpoints, and goals.':
    'からくり用心棒\n中央、チェックポイント、ゴールの付近に着くと、強力な物理攻撃を放つ。',
  'Contradance\nAfflicts nearby enemies with Seduced.\nSeduced Effect: Renders targets unable to act of their own volition\nDuration: 2s\nDamage dealt by the dancer extends the effect duration by 2s. This effect can only be extended once.':
    'コントラダンス\n自身の周囲の敵を誘惑する。\n誘惑効果：心奪われ行動できなくなり、勝手に動いてしまう。\n効果時間：2秒\n自身から誘惑状態の対象にダメージを与えると、誘惑の効果時間が2秒延長される。この効果は一度しか発動しない。',
  "Creates a barrier that will nullify the next status affliction that can be removed by Purify.\nGrants Warden's Grace upon successfully removing or nullifying a status affliction.":
    '次に受ける浄化で解除可能な状態異常を1つ防ぐバリアを張る。\n状態異常の解除かバリアで防ぐことに成功した場合、「時神の護り」が付与される。',
  'Damage over time\nPotency: 9,000': '継続ダメージを受ける。\n威力：9000',
  'Defeating an enemy under the effect of Death Link will grant Unsealed Seiton Tenchu, allowing a second execution of Seiton Tenchu.':
    '死の連鎖の対象が戦闘不能になると、忍者に「星遁天誅実行可」が付与され、星遁天誅を再使用できる。',
  'Unable to move.': '移動できない。',
  "Doton\nCreates a patch of corrupted earth, dealing damage with a potency of 3,000 to any enemies who enter.\nReduces the ninja's damage taken by 15% while standing in the patch.":
    '土遁の術\n範囲内に入った敵に継続ダメージを与える。\n威力：3000\n範囲内にいる自身の被ダメージを15％軽減する。',
  'Eruption\nThe Volcanic Heart periodically erupts, scattering self-destructing bombs across the field. Those who fail to avoid their explosive radii will take damage.':
    '噴火\n火山が定期的に噴火し、自爆するボムが飛び散る。爆発の範囲内にいるとダメージを受ける。',
  'Everlasting Flight\nGradually restores own HP and the HP of all nearby party members.\nCure Potency: 4,000\nDuration: 18s\nAdditional Effect: Restores HP when HP falls below 25% or upon effect duration expiration\nCure Potency: 16,000':
    '不死鳥の翼\n周囲のパーティメンバーのＨＰを継続回復する。\n回復力：4000\n効果時間：18秒\n対象のＨＰが25％を下回るか効果時間が経過すると、回復効果が発動する。\n回復力：16000',
  "Forcibly transforms target into a diminutive creature, preventing them from using actions other than Purify.\nIncreases target's damage taken by 20%.":
    'カッパもしくはポーキーに変身し、浄化以外のアクションを実行できない。\n受けるダメージが20％上昇する。',
  'Geyser\nThe force of the geyser will deal damage to and knock back any who approach its center.':
    '間欠泉\n中心に近づくとダメージを受け、ノックバックする。',
  'Greatly increases player movement speed.': '移動速度が大きく上昇する。',
  'Heat waves\nHeat waves atop the Red Sands will deal damage over time to all competitors.':
    '灼熱波\n全員が継続ダメージを受ける。',
  'A stifling magic is preventing the use of any actions.':
    '沈黙してアクションを実行できない。',
  'Increases damage dealt and healing potency by 10%, while also increasing movement speed by 25%.':
    '与ダメージと回復効果を10％上昇させ、移動速度を25％上昇させる。',
  'Increases damage dealt and healing potency by 20%.':
    '与ダメージと回復効果を20％上昇させる。',
  'Increases damage dealt and healing potency by 30%.\nEffect is reduced by 10% every 5 seconds.':
    '与ダメージと回復効果を30％上昇させる。\nこの効果は、5秒ごとに10％ずつ低下する。',
  'Increases damage dealt by 10% and movement speed by 25%.\nEffect also gradually fills the limit gauge when targets are in combat.':
    '与ダメージを10％、移動速度を25％上昇させる。\nさらに、対象が戦闘状態の場合は、リミットゲージを継続増加させる。',
  'Increases damage dealt by 10%.': '与ダメージを10％上昇させる。',
  'Increases damage dealt by 15%.': '与ダメージを15％上昇させる。',
  'Increases damage dealt by 25% and damage suffered by 15%.':
    '与ダメージを25％上昇させる代わりに被ダメージが15％上昇する。',
  'Increases damage dealt by 5%.': '与ダメージを5％上昇させる。',
  'Increases damage dealt by 8%, while reducing damage taken by 8%.':
    '与ダメージを8％上昇させ、被ダメージを8％軽減する。',
  'Increases damage dealt.': '与ダメージを上昇させる。',
  'Increases damage the red mage deals to target by 15% while lowering damage taken from target by 15%.':
    '赤魔道士から対象に与えるダメージを15％上昇させ、さらに対象から受けるダメージを15％軽減させる。',
  'Increases damage the samurai deals to this target by 15%.':
    '侍から対象に与えるダメージを15％上昇させる。',
  'Increases damage the samurai deals to this target by 25%.':
    '侍から対象に与えるダメージを25％上昇させる。',
  'Increases damage the viper deals to this target by 25%.':
    'ヴァイパーから対象に与えるダメージを25％上昇させる。',
  "Increases target's damage taken by 10%, while reducing HP recovered by healing actions by 15%.":
    '受けるダメージを10％上昇させ、さらに受ける回復効果を15％減少させる。',
  "Increases target's damage taken by 10%.": '受けるダメージを10％上昇させる。',
  "Increases target's damage taken by 20%.": '受けるダメージを20％上昇させる。',
  "Increases target's damage taken by 5%.": '受けるダメージを5％上昇させる。',
  'Megaflare\nDeals unaspected damage with a potency of 20,000 to all nearby enemies.':
    'メガフレア\n周囲の敵に範囲魔法攻撃。\n威力：20000',
  'Mesotes\nParty members inside: Negates all damage from enemies who are not under the effect of Lype.\nEnemies inside: Lype, damage over time with a potency of 9,000.\nThe barrier can be relocated once before its effect expires.':
    'メソテース\n範囲内のパーティメンバー：「リュペー」が付与されていない敵からのダメージを無効化する。\n範囲内の敵：「リュペー」による継続ダメージを受ける。威力：9000\n効果時間中に一度だけ、別の地点にシールドを生成しなおすことができる。',
  'Most attacks cannot reduce your HP to less than 1, and you absorb 100% of weaponskill damage dealt as HP.':
    '一部を除くすべての攻撃に対してＨＰが1より減ることがなくなる。さらに自身のウェポンスキルに与ダメージの100％分のＨＰを吸収する効果を付与する。',
  'Negates all damage from enemies who are not under the effect of Lype.':
    '「リュペー」が付与されていない敵からのダメージを無効化する。',
  'Nullifies status afflictions that can be removed by Purify, as well as knockback and draw-in effects.':
    '浄化で解除可能な状態異常とノックバック、引き寄せの効果を無効化する。',
  'Pile of gold\nPlayers who get their hands on a pile of gold will enjoy a boost to the limit gauge.':
    '小判\n取るとリミットゲージが増える。',
  'Unable to execute actions.': 'アクションを実行できない。',
  'Frozen solid and unable to execute actions.':
    '凍りついてアクションを実行できない。',
  'Red Sands Antlion\nDrags all players in range deep into the nest, rendering them immobile before erupting from the sands to deal massive damage.':
    'アントリオン\n範囲内の全員を巣の奥へ引きずり込んで動けなくし、砂から飛び出して大ダメージを与える。',
  'Reduces damage taken by 25% while increasing HP recovered by healing actions and movement speed by 25%.':
    '被ダメージを25％軽減し、さらに受ける回復効果と移動速度を25％上昇させる。',
  'Reduces damage taken by 33% and delivers an attack with a potency of 4,000 every time you suffer damage.\nAdditional Effect: Afflicts target with Kuzushi':
    '被ダメージを33％軽減させ、かつ攻撃を受けた場合に反撃ダメージを与える。\n反撃威力：4000\n反撃効果：対象に「崩し」を付与する。',
  'Reduces damage taken by 50% and grants immunity to Stun, Heavy, Bind, Silence, Half-asleep, Sleep, Deep Freeze, and knockback and draw-in effects.\nUnable to move while under the effect of Hardened Scales.':
    '被ダメージを50％軽減させ、さらに浄化で解除可能な状態異常とノックバック、引き寄せの効果を無効化する。\n効果中は移動できない。',
  'Reduces damage taken by 99% and grants immunity to Stun, Heavy, Bind, Silence, Deep Freeze, and knockback and draw-in effects.\nDuration: 4s\nRecast: 30s':
    '受けるダメージを99％軽減させる。さらに、浄化で解除可能な状態異常とノックバック、引き寄せの効果を無効化する。\n効果時間：4秒\nリキャストタイム：30秒',
  'Reduces damage taken by 99% and grants immunity to Stun, Heavy, Bind, Silence, Deep Freeze, and knockback and draw-in effects.\nMovement speed is reduced by 33% for the duration of this effect.':
    '受けるダメージを99％軽減させる。さらに、浄化で解除可能な状態異常とノックバック、引き寄せの効果を無効化する。\n移動速度が33％低下する。',
  'Reduces damage taken by 99% and grants immunity to Stun, Heavy, Bind, Silence, Deep Freeze, and knockback and draw-in effects.\nMovement speed is reduced by 33% for the duration of this effect.\nShield Smite and Chain Stratagem halve the defensive bonus of Guard.':
    '受けるダメージを99％軽減させる。さらに、浄化で解除可能な状態異常とノックバック、引き寄せの効果を無効化する。\n移動速度が33％低下する。\nシールドスマイトと連環計は、防御の被ダメージ軽減効果を半減させる。',
  'Movement speed is reduced.': '移動速度が低下する。',
  "Relentless Rush\nUnleashes a flurry of blade strikes on nearby enemies, dealing damage over time with a potency of 4,500 and reducing damage taken by 25% until effect expires.\nAdditional Effect: Afflicts target with Relentless Shrapnel, increasing target's damage taken by 5%":
    '連続剣\n自身の周囲の敵に継続的に範囲物理攻撃。\n威力：4500\n効果時間中は自身の被ダメージを25％軽減する。\n追加効果：対象の被ダメージを5％上昇させる。',
  'Renders target unable to move.': '移動できない。',
  'Renders targets unable to act of their own volition.\nDamage dealt by the dancer extends the effect duration by 2s. This effect can only be extended once.':
    '心奪われ行動できなくなり、勝手に動いてしまう。\n踊り子からダメージを受けると、効果時間が2秒延長される。この効果は一度しか発動しない。',
  'Renders you impervious to most attacks.':
    '一部を除くすべてのダメージを無効化する。',
  'Restores your HP and MP to maximum. Casting will be interrupted when damage is taken.':
    '自身のＨＰとＭＰを全回復する。詠唱中に敵から攻撃を受けると、詠唱が中断される。',
  "Rush to a target party member's side.\nAdditional Effect: Take all damage intended for the targeted party member\nDuration: 8s\nRecast: 30s":
    'パーティメンバーひとりを対象として、対象の目前まで素早く移動する。\n追加効果：対象が受ける攻撃を肩代わりする。\n効果時間：8秒\nリキャストタイム：30秒',
  'Sabotender\nUnleashes 100,000 Needles upon all players in range. As the needles are split between affected players, the damage dealt to each player will change accordingly.':
    'サボテンダー\n範囲内の全員に針十万本を放つ。針は範囲内の人数で分け合うため、受けるダメージは人数によって変わる。',
  "Salted Earth\nCreates a patch of salted earth, dealing unaspected damage over time to any enemies inside.\nPotency: 5,000\nAdditional Effect: Gradually restores the dark knight's HP and reduces damage taken by 20% while standing in the patch":
    'ソルトアース\n範囲内に入った敵に継続ダメージを与える。\n威力：5000\n範囲内にいる自身のＨＰを継続回復し、さらに受けるダメージを20％軽減させる。',
  'Sandpearl shroud\nPlayers standing in one of the small circular indicators on the ground will be granted HP recovery and a boost to the limit gauge.':
    '回復の円\n地面の小さな円の中にいると、ＨＰが回復し、リミットゲージが増える。',
  'Seraph\nAutomatically casts Seraphic Veil on party members within 30 yalms.\nAutomatically grants Seraphic Illumination to party members within 15 yalms.\nSeraphic Illumination Effect: Increases HP recovery via healing actions on self by 10%':
    'セラフィム\n周囲30m以内にいるパーティメンバーにセラフィックヴェールを実行する。\n周囲15m以内にいるパーティメンバーに「セラフィックイルミネーション」を付与し続ける。\nセラフィックイルミネーション効果：受けるＨＰ回復効果を10％上昇させる。',
  'Sky Shatter\nDelivers an attack with a potency of 16,000 to all nearby enemies.\nPotency is doubled when targets are within 5 yalms.\nAdditional Effect: Creates a barrier around self that absorbs damage equivalent to a heal of 24,000 potency':
    'スカイシャッター\n周囲の敵に範囲物理攻撃を実行する。\n威力：16000\n対象との距離が5m以内の場合は、威力が2倍になる。\n追加効果：自身に一定量のダメージを防ぐバリアを張る。\nバリア量：回復力24000相当',
  'Swift Sprint\nGreatly increases player movement speed.':
    'スーパースプリント\n移動速度が大きく上昇する。',
  'Tenebrae Lemurum\nAfflicts nearby enemies with Hysteria.\nHysteria Effect: Afflicted enemies are unable to act of their own free will\nDuration: 2s':
    'レムール・テネブレー\n自身の周囲の敵に「恐慌」を付与する。\n恐慌効果：恐怖で行動できなくなり、勝手に動いてしまう。\n効果時間：2秒',
  'Terminal Trigger\nDelivers an attack with a potency of 12,000 to all nearby enemies.\nAdditional Effect: Stun for 3s':
    'フィニッシュトリガー\n自身の周囲の敵に範囲物理攻撃。\n威力：12000\n追加効果：対象をスタンさせる。\n効果時間：3秒',
  'The paladin takes all damage intended for the targeted party member.':
    'ナイトが攻撃を肩代わりする。',
  'Trick floor\nStanding upon a trick floor for too long will trigger a Tatami Twist, launching the unwitting loiterer into the air and inflicting damage.':
    'どんでん返し\n長く乗っていると作動し、打ち上げられてダメージを受ける。',
  'Turbulence\nPlayers cast up into the air by turbulence will take damage upon being returned unceremoniously to the ground.\nBlack chocobo feathers grant a soft landing, nullifying the typical damage taken from turbulence.\nThose who do not wish to go flying can negate the effects of turbulence by using Guard.':
    '乱気流\n打ち上げられたプレイヤーは、着地時にダメージを受ける。\n黒チョコボの羽根に乗っていると安全に着地でき、ダメージを受けない。\n防御を使うと、乱気流の効果を無効化できる。',
  'Twister\nStumbling into these twisters will result in damage and knockback.':
    '竜巻\n触れるとダメージを受け、ノックバックする。',
  '{0} cooldown': '{0}のリキャスト',

  // Statuses in the replay
  'Guard, halved': '防御［弱］',
  'Nullifying status afflictions that can be removed by Purify.':
    '浄化で解除できる弱体効果を無効化する。',
  'Nullifying status afflictions that can be removed by Purify, as well as knockback and draw-in effects.':
    '浄化で解除できる弱体効果と、ノックバック、引き寄せを無効化する。',
  'Damage dealt and potency of HP restoration actions are increased. Movement speed is also increased.':
    '与ダメージとHP回復量が上昇し、移動速度も上がる。',
  'Shrunk to a fraction of your normal size. Damage dealt and movement speed are reduced, while damage taken is increased.':
    '体が小さくなり、与ダメージと移動速度が低下し、被ダメージが上昇する。',
  'Movement speed is increased while weaponskill and spell cast and recast time are reduced.':
    '移動速度が上昇し、ウェポンスキルと魔法のキャストとリキャストが短くなる。',
  Website: 'ウェブサイト',
  "Uploads the scoreboard, advanced stats, 2D replay, timeline, graphs, actions and your rank for ranked Crystalline Conflict matches from Season 12 on.\n\nAll ten players' character names are public on the website.\n\nChat, account IDs and other game modes are never uploaded.":
    'シーズン12以降のクリスタルコンフリクト（ランクマッチ）のスコアボード、詳細データ、2Dリプレイ、タイムライン、グラフ、アクション、自分のランクをアップロードします。\n\n参加した10人全員のキャラクター名がウェブサイトで公開されます。\n\nチャット、アカウントID、他のコンテンツは一切送信されません。',
  'Getting your link...': 'リンクを取得中...',
  'No link yet.': 'リンクはまだありません。',
  'Try again': '再試行',
  Copy: 'コピー',
  'Open Lodestone': 'Lodestoneを開く',
  View: '表示',
  Check: '確認',
  Verified: '確認済み',
  "Hidden from the Lodestone search? Paste the link to this character's Lodestone page. The profile only has to be public until it's verified.":
    'Lodestoneの検索に表示されない場合は、このキャラクターのLodestoneのページのリンクを貼り付けてください。プロフィールの公開は確認が終わるまでで構いません。',
  'Check link': 'リンクを確認',
  'Include advanced stats and 2D replays': '詳細データと2Dリプレイを含める',
  'Without these, matches only show the default scoreboard. Turning this on uploads your matches again to add them.':
    'オフの場合、通常のスコアボードだけが表示されます。オンにすると、追加のためにこれまでの試合を再アップロードします。',
  'Include timeline, graphs and actions':
    'タイムライン、グラフ、アクションを含める',
  'The same as those tabs in the match details. Turning this on uploads your matches again to add them.':
    '試合詳細の各タブと同じ内容です。オンにすると、追加のためにこれまでの試合を再アップロードします。',
  '2. Put this link in your Lodestone profile':
    '2. このリンクをLodestoneのプロフィールに貼る',
  'Paste it into your character profile text. This proves the character is yours, and nothing is uploaded until you do. The same link works for all your characters.':
    'キャラクターのプロフィール文に貼り付けてください。本人のキャラクターであることの確認に使い、それまでは何もアップロードされません。同じリンクを全キャラクターで使えます。',
  '3. Check': '3. 確認する',
  "Save your profile, then press Check. Ranked matches you played with ccstats open will upload and your credit will show on the website. Your characters aren't linked to each other publicly.":
    'プロフィールを保存してから「確認」を押してください。ccstatsを開いてプレイしたランクマッチがアップロードされ、クレジットがウェブサイトに表示されます。キャラクター同士の関連は公開されません。',
  'Your characters show here once you played a match.':
    '試合をするとキャラクターがここに表示されます。',
  'Matches not uploaded: {0}.': '未アップロードの試合：{0}',
  'Upload now': '今すぐアップロード',
  '1. Share': '1. 共有',
  'Share my ranked Crystalline Conflict matches':
    'クリスタルコンフリクト（ランクマッチ）の試合を共有する',
  'Delete my data': 'データを削除',
  "Hold Ctrl to click. Turns off sharing and deletes your uploads from the website. Matches someone else also uploaded stay up, with your name in them. Your local match history isn't affected.":
    'Ctrlを押しながらクリックしてください。共有をオフにし、アップロードしたデータをウェブサイトから削除します。他の人もアップロードした試合は、名前を含めて残ります。このPCの試合履歴には影響しません。',
  'Share your ranked matches?': 'ランクマッチを共有しますか？',
  'Upload your ranked matches to ccstats.vercel.app? It has standings, player profiles and match history.':
    'ランクマッチの試合をccstats.vercel.appにアップロードしますか？ランキング、プレイヤーのプロフィール、試合履歴を見られるサイトです。',
  "To verify your character, you'll get a link to put in your Lodestone profile. Matches you already played with ccstats open upload after that. You can turn this off or delete your data in Settings > Website.":
    'キャラクターの確認のため、Lodestoneのプロフィールに貼るリンクが発行されます。確認後、これまでにccstatsを開いてプレイした試合がアップロードされます。「設定」の「ウェブサイト」でいつでも共有をやめたり、データを削除したりできます。',
  Share: '共有する',
  "Don't share": '共有しない',
  'Uploading {0}/{1}...': 'アップロード中 {0}/{1}...',
  'Uploaded {0}/{1}. The website is busy, retrying in a minute.':
    '{0}/{1}件をアップロードしました。サイトが混み合っているため、1分後に再試行します。',
  'The website refused {0} ({1}).': '{0}件が拒否されました（{1}）。',
  'Uploaded matches: {0}.': 'アップロードした試合：{0}件。',
  'Something went wrong.': '問題が発生しました。',
  "Couldn't reach the website.": 'ウェブサイトに接続できませんでした。',
  'Checking {0}...': '{0}を確認中...',
  '{0} is verified. You can remove the link from your profile.':
    '{0}を確認しました。プロフィールのリンクは削除して構いません。',
  'Your website data was deleted and sharing is off.':
    'ウェブサイトのデータを削除し、共有をオフにしました。',
  "Couldn't find that character on the Lodestone. If it's hidden from the character search, paste the link to its Lodestone page under Check.":
    'Lodestoneでこのキャラクターが見つかりませんでした。検索に表示されない場合は、Lodestoneのページのリンクを下に貼り付けてください。',
  "Couldn't reach the Lodestone. Try again later.":
    'Lodestoneに接続できませんでした。しばらくしてからもう一度お試しください。',
  "That Lodestone profile is private, so the link can't be read. Make it public for a moment and press Check again.":
    'Lodestoneのプロフィールが非公開のため、リンクを確認できません。一時的に公開して、もう一度「確認」を押してください。',
  "That isn't a link to a character's Lodestone page.":
    'キャラクターのLodestoneのページのリンクではありません。',
  "The link isn't in that character's Lodestone profile yet. Make sure this is the character selected on the Lodestone, and that you saved the profile.":
    'このキャラクターのLodestoneのプロフィールにリンクがまだありません。Lodestoneで選択中のキャラクターが正しいか、プロフィールを保存したかを確認してください。',
  "There's no character at that Lodestone link.":
    'そのリンクにキャラクターが見つかりませんでした。',
  'Too many requests. Try again in a minute.':
    'アクセスが集中しています。1分後にもう一度お試しください。',
};

export default ja;
