// pvpstats-export: dumps Crystalline Conflict matches (and optional timelines)
// from the PvpStats Dalamud plugin's LiteDB database as JSON, for XIV Recorder.
//
// Usage:
//   pvpstats-export <pvpstats-dir> <output.json> [sinceUnixMs] [--include-timelines]
//   pvpstats-export --timeline <pvpstats-dir> <timelineId> <output.json>
//
// The database is copied (data.db + data-log.db) to a temp folder before
// opening so we never contend with the plugin's own file handle, and so the
// write-ahead log is applied to the copy rather than the live file.
using System.Text.Json;
using System.Text.Json.Nodes;
using LiteDB;

if (args.Length < 2)
{
    Console.Error.WriteLine("usage: pvpstats-export <pvpstats-dir> <output.json> [sinceUnixMs] [--include-timelines]");
    Console.Error.WriteLine("   or: pvpstats-export --timeline <pvpstats-dir> <timelineId> <output.json>");
    return 2;
}

bool singleTimelineMode = args[0] == "--timeline";
if (singleTimelineMode && args.Length < 4)
{
    Console.Error.WriteLine("usage: pvpstats-export --timeline <pvpstats-dir> <timelineId> <output.json>");
    return 2;
}

var dir = singleTimelineMode ? args[1] : args[0];
var timelineIdArg = singleTimelineMode ? args[2] : null;
var outFile = singleTimelineMode ? args[3] : args[1];

long sinceMs = 0;
bool includeTimelines = false;

if (!singleTimelineMode)
{
    for (int i = 2; i < args.Length; i++)
    {
        if (args[i] == "--include-timelines")
        {
            includeTimelines = true;
        }
        else if (long.TryParse(args[i], out var parsed))
        {
            sinceMs = parsed;
        }
    }
}

var src = Path.Combine(dir, "data.db");
if (!File.Exists(src))
{
    Console.Error.WriteLine($"not found: {src}");
    return 3;
}

var temp = Path.Combine(Path.GetTempPath(), "xivrecorder-pvpstats-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(temp);

try
{
    File.Copy(src, Path.Combine(temp, "data.db"));
    var log = Path.Combine(dir, "data-log.db");
    if (File.Exists(log) && new FileInfo(log).Length > 0)
    {
        File.Copy(log, Path.Combine(temp, "data-log.db"));
    }

    var jsonOpts = new JsonSerializerOptions { WriteIndented = false };

    using (var db = new LiteDatabase($"Filename={Path.Combine(temp, "data.db")};ReadOnly=false"))
    {
        if (singleTimelineMode)
        {
            var tlCol = db.GetCollection("cctimeline");
            BsonDocument? tdoc = null;
            if (!string.IsNullOrEmpty(timelineIdArg))
            {
                try
                {
                    tdoc = tlCol.FindById(new ObjectId(timelineIdArg));
                }
                catch
                {
                    tdoc = tlCol.FindById(timelineIdArg);
                }
            }

            if (tdoc == null)
            {
                File.WriteAllText(outFile, "null");
                Console.WriteLine("timeline not found");
                return 0;
            }

            var timelineJson = ConvertTimeline(tdoc);
            File.WriteAllText(outFile, timelineJson.ToJsonString(jsonOpts));
            Console.WriteLine("exported 1 timeline");
            return 0;
        }

        var results = new JsonArray();
        var col = db.GetCollection("ccmatch");
        var timelines = includeTimelines ? db.GetCollection("cctimeline") : null;

        foreach (var doc in col.FindAll())
        {
            var match = ConvertMatch(doc);
            if (match == null) continue;
            var start = match["matchStart"]?.GetValue<long?>() ?? match["dutyStart"]?.GetValue<long?>() ?? 0;
            if (start < sinceMs) continue;

            if (timelines != null && !doc["TimelineId"].IsNull)
            {
                var tdoc = timelines.FindById(doc["TimelineId"]);
                if (tdoc != null)
                {
                    match["timeline"] = ConvertTimeline(tdoc);
                }
            }

            results.Add((JsonNode)match);
        }

        File.WriteAllText(outFile, results.ToJsonString(jsonOpts));
        Console.WriteLine($"exported {results.Count} matches");
        return 0;
    }
}
catch (Exception e)
{
    Console.Error.WriteLine(e.ToString());
    return 1;
}
finally
{
    try { Directory.Delete(temp, true); } catch { /* best effort */ }
}

static long? Ms(BsonValue v) => v.IsDateTime ? new DateTimeOffset(v.AsDateTime.ToUniversalTime()).ToUnixTimeMilliseconds() : null;

static string? Alias(BsonValue v)
{
    if (!v.IsDocument) return null;
    var d = v.AsDocument;
    var name = d["Name"].IsString ? d["Name"].AsString : "";
    var world = d["HomeWorld"].IsString ? d["HomeWorld"].AsString : "";
    return string.IsNullOrEmpty(name) ? null : $"{name} {world}".Trim();
}

static (string Name, string World) AliasParts(BsonValue v)
{
    if (!v.IsDocument) return ("", "");
    var d = v.AsDocument;
    var name = d["Name"].IsString ? d["Name"].AsString : "";
    var world = d["HomeWorld"].IsString ? d["HomeWorld"].AsString : "";
    return (name, world);
}

static JsonObject? ConvertMatch(BsonDocument doc)
{
    if (!doc["IsCompleted"].AsBoolean) return null;
    if (doc["IsDeleted"].IsBoolean && doc["IsDeleted"].AsBoolean) return null;

    var teams = new JsonObject();
    var postTeams = doc["PostMatch"].IsDocument ? doc["PostMatch"].AsDocument["Teams"] : BsonValue.Null;

    foreach (var teamName in new[] { "Astra", "Umbra" })
    {
        var team = doc["Teams"].IsDocument ? doc["Teams"].AsDocument[teamName] : BsonValue.Null;
        var post = postTeams.IsDocument ? postTeams.AsDocument[teamName] : BsonValue.Null;
        if (!team.IsDocument) continue;

        var players = new JsonArray();
        var statsByAlias = new Dictionary<string, BsonDocument>();

        if (post.IsDocument && post.AsDocument["PlayerStats"].IsArray)
        {
            foreach (var ps in post.AsDocument["PlayerStats"].AsArray)
            {
                if (!ps.IsDocument) continue;
                var a = Alias(ps.AsDocument["Player"]);
                if (a != null) statsByAlias[a] = ps.AsDocument;
            }
        }

        double teamCrystalTime = 0;

        if (team.AsDocument["Players"].IsArray)
        {
            foreach (var p in team.AsDocument["Players"].AsArray)
            {
                if (!p.IsDocument) continue;
                var pd = p.AsDocument;
                var alias = Alias(pd["Alias"]) ?? "";
                var (pName, pWorld) = AliasParts(pd["Alias"]);
                statsByAlias.TryGetValue(alias, out var st);

                var player = new JsonObject
                {
                    ["name"] = pName,
                    ["world"] = pWorld,
                    ["job"] = pd["Job"].IsString ? pd["Job"].AsString : "",
                    ["jobId"] = pd["ClassJobId"].IsNumber ? pd["ClassJobId"].AsInt32 : 0,
                    ["team"] = teamName,
                };

                if (pd["Rank"].IsDocument)
                {
                    var r = pd["Rank"].AsDocument;
                    player["rankTier"] = r["Tier"].IsString ? r["Tier"].AsString : "None";
                    player["rankRiser"] = r["Riser"].IsNumber ? r["Riser"].AsInt32 : 0;
                }

                if (st != null)
                {
                    player["kills"] = st["Kills"].IsNumber ? st["Kills"].AsInt32 : 0;
                    player["deaths"] = st["Deaths"].IsNumber ? st["Deaths"].AsInt32 : 0;
                    player["assists"] = st["Assists"].IsNumber ? st["Assists"].AsInt32 : 0;
                    player["damageDealt"] = st["DamageDealt"].IsNumber ? st["DamageDealt"].AsInt64 : 0;
                    player["damageTaken"] = st["DamageTaken"].IsNumber ? st["DamageTaken"].AsInt64 : 0;
                    player["hpRestored"] = st["HPRestored"].IsNumber ? st["HPRestored"].AsInt64 : 0;
                    // TimeOnCrystal is a .NET TimeSpan (ticks, 100ns).
                    var toc = st["TimeOnCrystal"].IsNumber ? st["TimeOnCrystal"].AsInt64 / 10_000_000.0 : 0;
                    player["timeOnCrystal"] = toc;
                    teamCrystalTime += toc;
                }

                players.Add((JsonNode)player);
            }
        }

        var t = new JsonObject
        {
            ["progress"] = team.AsDocument["Progress"].IsNumber ? team.AsDocument["Progress"].AsDouble : 0,
            ["players"] = players,
        };

        if (post.IsDocument && post.AsDocument["TeamStats"].IsDocument)
        {
            var ts = post.AsDocument["TeamStats"].AsDocument;
            t["kills"] = ts["Kills"].IsNumber ? ts["Kills"].AsInt32 : 0;
            t["deaths"] = ts["Deaths"].IsNumber ? ts["Deaths"].AsInt32 : 0;
            t["assists"] = ts["Assists"].IsNumber ? ts["Assists"].AsInt32 : 0;
            t["damageDealt"] = ts["DamageDealt"].IsNumber ? ts["DamageDealt"].AsInt64 : 0;
            t["damageTaken"] = ts["DamageTaken"].IsNumber ? ts["DamageTaken"].AsInt64 : 0;
            t["hpRestored"] = ts["HPRestored"].IsNumber ? ts["HPRestored"].AsInt64 : 0;
            t["timeOnCrystal"] = ts["TimeOnCrystal"].IsNumber
                ? ts["TimeOnCrystal"].AsInt64 / 10_000_000.0
                : teamCrystalTime;
        }

        teams[teamName] = t;
    }

    var o = new JsonObject
    {
        ["id"] = doc["_id"].IsObjectId ? doc["_id"].AsObjectId.ToString() : doc["_id"].ToString(),
        ["timelineId"] = doc["TimelineId"].IsObjectId ? doc["TimelineId"].AsObjectId.ToString() : null,
        ["dutyStart"] = Ms(doc["DutyStartTime"]),
        ["matchStart"] = Ms(doc["MatchStartTime"]),
        ["matchEnd"] = Ms(doc["MatchEndTime"]),
        ["arena"] = doc["Arena"].IsString ? doc["Arena"].AsString : null,
        ["matchType"] = doc["MatchType"].IsString ? doc["MatchType"].AsString : null,
        ["territoryId"] = doc["TerritoryId"].IsNumber ? doc["TerritoryId"].AsInt32 : 0,
        ["winner"] = doc["MatchWinner"].IsString ? doc["MatchWinner"].AsString : "Unknown",
        ["localPlayer"] = Alias(doc["LocalPlayer"]),
        ["isOvertime"] = doc["IsOvertime"].IsBoolean && doc["IsOvertime"].AsBoolean,
        ["isBookmarked"] = doc["IsBookmarked"].IsBoolean && doc["IsBookmarked"].AsBoolean,
        ["tags"] = doc["Tags"].IsString ? doc["Tags"].AsString : "",
        ["dataCenter"] = doc["DataCenter"].IsString ? doc["DataCenter"].AsString : null,
        ["teams"] = teams,
    };

    if (doc["PostMatch"].IsDocument)
    {
        var pm = doc["PostMatch"].AsDocument;
        if (pm["MatchDuration"].IsNumber) o["duration"] = pm["MatchDuration"].AsInt64 / 10_000_000.0;
        foreach (var (key, field) in new[] { ("rankBefore", "RankBefore"), ("rankAfter", "RankAfter") })
        {
            if (!pm[field].IsDocument) continue;
            var r = pm[field].AsDocument;
            o[key] = new JsonObject
            {
                ["tier"] = r["Tier"].IsString ? r["Tier"].AsString : "None",
                ["riser"] = r["Riser"].IsNumber ? r["Riser"].AsInt32 : 0,
                ["stars"] = r["Stars"].IsNumber ? r["Stars"].AsInt32 : 0,
                ["credit"] = r["Credit"].IsNumber ? r["Credit"].AsInt32 : 0,
            };
        }
    }

    // Local player's team, derived from the roster.
    var local = o["localPlayer"]?.GetValue<string>();
    if (local != null)
    {
        foreach (var teamName in new[] { "Astra", "Umbra" })
        {
            if (teams[teamName]?["players"] is JsonArray arr &&
                arr.Any(p => $"{p?["name"]} {p?["world"]}".Trim() == local))
            {
                o["localTeam"] = teamName;
            }
        }
    }

    return o;
}

static JsonArray ConvertProgressArray(BsonValue arrVal, double divisor)
{
    var arr = new JsonArray();
    if (!arrVal.IsArray) return arr;
    foreach (var item in arrVal.AsArray)
    {
        if (!item.IsDocument) continue;
        var d = item.AsDocument;
        var ts = Ms(d["Timestamp"]);
        if (ts == null) continue;
        var pts = d["Points"].IsNumber ? d["Points"].AsDouble / divisor : 0.0;
        arr.Add((JsonNode)new JsonObject
        {
            ["t"] = ts,
            ["p"] = Math.Round(pts, 1),
        });
    }
    return arr;
}

// How a player was at a moment: HP, MP, shield and statuses.
static JsonObject? Snapshot(BsonValue v)
{
    if (!v.IsDocument) return null;
    var d = v.AsDocument;
    long Num(string key) => d[key].IsNumber ? d[key].AsInt64 : 0;
    var statuses = new JsonArray();
    if (d["Statuses"].IsArray)
    {
        foreach (var s in d["Statuses"].AsArray)
        {
            if (!s.IsDocument || !s.AsDocument["StatusId"].IsNumber) continue;
            var id = s.AsDocument["StatusId"].AsInt64;
            // The plugin leaves these out too: food, world and queue statuses.
            if (id is (>= 360 and <= 368) or 48 or 902 or 1078 or 1411 or 3190 or (>= 4086 and <= 4089)) continue;
            var stacks = s.AsDocument["Param"].IsNumber ? s.AsDocument["Param"].AsInt64 : 0;
            statuses.Add((JsonNode)new JsonArray(id, stacks));
        }
    }
    return new JsonObject
    {
        ["hp"] = Num("CurrentHP"),
        ["maxHp"] = Num("MaxHP"),
        ["mp"] = Num("CurrentMP"),
        ["maxMp"] = Num("MaxMP"),
        ["shield"] = Num("ShieldPercents"),
        ["statuses"] = statuses,
    };
}

// By player name, without the world. Whoever is in `into` already stays.
static void AddSnapshots(JsonObject into, BsonValue v)
{
    if (!v.IsDocument) return;
    foreach (var (alias, value) in v.AsDocument)
    {
        var name = string.Join(' ', alias.Split(' ').Take(2));
        if (!into.ContainsKey(name) && Snapshot(value) is { } snapshot) into[name] = snapshot;
    }
}

static JsonObject ConvertTimeline(BsonDocument tdoc)
{
    // Secondary LB action IDs that PvpStats folds into the primary cast.
    const long SkyShatter = 29498;
    const long SkyShatter2 = 29499;
    const long TerminalTrigger = 29131;
    const long TerminalTrigger2 = 29469;
    const long Mesotes2 = 29267;
    const long SouthernCross = 41498;
    const long EverlastingFlight = 29680;

    // 1. Limit Breaks (combining casts + matched impact effects)
    var lbEffects = new List<(long ActionId, string ActorAlias, long Ts, List<string> TargetNames, BsonValue Snapshots)>();
    if (tdoc["LimitBreakEffects"].IsArray)
    {
        foreach (var item in tdoc["LimitBreakEffects"].AsArray)
        {
            if (!item.IsDocument) continue;
            var d = item.AsDocument;
            var ts = Ms(d["Timestamp"]);
            if (ts == null || !d["ActionId"].IsNumber) continue;
            var actionId = d["ActionId"].AsInt64;
            var actorAlias = Alias(d["Actor"]) ?? "";
            var targets = new List<string>();
            if (d["PlayerTargets"].IsArray)
            {
                foreach (var pt in d["PlayerTargets"].AsArray)
                {
                    var (tn, _) = AliasParts(pt);
                    if (!string.IsNullOrEmpty(tn)) targets.Add(tn);
                }
            }
            lbEffects.Add((actionId, actorAlias, ts.Value, targets, d["Snapshots"]));
        }
    }

    var lbArray = new JsonArray();
    var lbCountByAlias = new Dictionary<string, int>();

    if (tdoc["LimitBreakCasts"].IsArray)
    {
        foreach (var item in tdoc["LimitBreakCasts"].AsArray)
        {
            if (!item.IsDocument) continue;
            var d = item.AsDocument;
            var ts = Ms(d["Timestamp"]);
            if (ts == null || !d["ActionId"].IsNumber) continue;
            var actionId = d["ActionId"].AsInt64;
            if (actionId == SkyShatter2 || actionId == TerminalTrigger2 || actionId == Mesotes2)
                continue;

            var (actorName, actorWorld) = AliasParts(d["Actor"]);
            var actorAlias = Alias(d["Actor"]) ?? "";
            bool includeSelf = actionId == SouthernCross || actionId == EverlastingFlight;

            var affected = new List<string>();
            void AddTarget(string name)
            {
                if (string.IsNullOrEmpty(name)) return;
                if (!includeSelf && name == actorName) return;
                if (!affected.Contains(name)) affected.Add(name);
            }

            if (d["PlayerTargets"].IsArray)
            {
                foreach (var pt in d["PlayerTargets"].AsArray)
                {
                    var (tn, _) = AliasParts(pt);
                    AddTarget(tn);
                }
            }

            // Find matching impact effect within 8s after cast.
            long? effectTs = null;
            var castSnapshots = new JsonObject();
            var effectSnapshots = new JsonObject();
            AddSnapshots(castSnapshots, d["Snapshots"]);
            foreach (var ef in lbEffects)
            {
                if (ef.ActionId == actionId && ef.ActorAlias == actorAlias &&
                    ef.Ts >= ts.Value && (ef.Ts - ts.Value) <= 8000)
                {
                    effectTs = ef.Ts;
                    foreach (var tn in ef.TargetNames) AddTarget(tn);
                    AddSnapshots(effectSnapshots, ef.Snapshots);
                    break;
                }
            }

            // Merge secondary impact targets for SkyShatter and TerminalTrigger.
            if (effectTs != null && (actionId == SkyShatter || actionId == TerminalTrigger))
            {
                var secondaryId = actionId == SkyShatter ? SkyShatter2 : TerminalTrigger2;
                foreach (var ef in lbEffects)
                {
                    if (ef.ActionId == secondaryId && ef.ActorAlias == actorAlias &&
                        ef.Ts >= ts.Value && (ef.Ts - ts.Value) <= 8000)
                    {
                        foreach (var tn in ef.TargetNames) AddTarget(tn);
                        AddSnapshots(effectSnapshots, ef.Snapshots);
                        break;
                    }
                }
            }

            if (!string.IsNullOrEmpty(actorAlias))
            {
                lbCountByAlias[actorAlias] = lbCountByAlias.GetValueOrDefault(actorAlias) + 1;
            }

            var targetJson = new JsonArray();
            foreach (var tn in affected) targetJson.Add((JsonNode?)JsonValue.Create(tn));

            var lbObj = new JsonObject
            {
                ["actionId"] = actionId,
                ["timestamp"] = ts.Value,
                ["actor"] = actorName,
                ["actorWorld"] = actorWorld,
                ["targets"] = targetJson,
                ["ghosted"] = effectTs == null,
                ["castSnapshots"] = castSnapshots,
                ["effectSnapshots"] = effectSnapshots,
            };
            if (effectTs != null) lbObj["effectTimestamp"] = effectTs.Value;
            lbArray.Add((JsonNode)lbObj);
        }
    }

    // 2. Kills / Knockouts
    var killsArray = new JsonArray();
    if (tdoc["Kills"].IsArray)
    {
        foreach (var item in tdoc["Kills"].AsArray)
        {
            if (!item.IsDocument) continue;
            var d = item.AsDocument;
            var ts = Ms(d["Timestamp"]);
            if (ts == null) continue;
            var (vName, vWorld) = AliasParts(d["Victim"]);
            var (kName, kWorld) = AliasParts(d["CreditedKiller"]);
            var ko = new JsonObject
            {
                ["timestamp"] = ts.Value,
                ["victim"] = vName,
                ["victimWorld"] = vWorld,
            };
            if (!string.IsNullOrEmpty(kName))
            {
                ko["killer"] = kName;
                ko["killerWorld"] = kWorld;
            }
            if (Snapshot(d["VictimSnapshot"]) is { } victim) ko["victimSnapshot"] = victim;
            if (Snapshot(d["CreditedKillerSnapshot"]) is { } killer) ko["killerSnapshot"] = killer;
            killsArray.Add((JsonNode)ko);
        }
    }

    // 3. Map events
    var mapEventsArray = new JsonArray();
    if (tdoc["MapEvents"].IsArray)
    {
        foreach (var item in tdoc["MapEvents"].AsArray)
        {
            if (!item.IsDocument) continue;
            var d = item.AsDocument;
            var ts = Ms(d["Timestamp"]);
            if (ts == null) continue;
            mapEventsArray.Add((JsonNode)new JsonObject
            {
                ["timestamp"] = ts.Value,
                ["type"] = d["Type"].IsString ? d["Type"].AsString : d["Type"].ToString(),
            });
        }
    }

    // 4. Crystal & team progress graphs
    var crystalPos = ConvertProgressArray(tdoc["CrystalPosition"], 10.0);

    var teamProgress = new JsonObject();
    if (tdoc["TeamProgress"].IsDocument)
    {
        foreach (var teamName in new[] { "Astra", "Umbra" })
        {
            teamProgress[teamName] = ConvertProgressArray(tdoc["TeamProgress"].AsDocument[teamName], 10.0);
        }
    }

    var teamMidProgress = new JsonObject();
    if (tdoc["TeamMidProgress"].IsDocument)
    {
        foreach (var teamName in new[] { "Astra", "Umbra" })
        {
            teamMidProgress[teamName] = ConvertProgressArray(tdoc["TeamMidProgress"].AsDocument[teamName], 1.0);
        }
    }

    // 5. Key casts & per-player action analytics
    var keyCastsObj = new JsonObject();
    var actionsObj = new JsonObject();
    var medkitsByAlias = new Dictionary<string, (int Impacts, long Heal)>();

    if (tdoc["PlayerMedkitAnalytics"].IsDocument)
    {
        foreach (var kv in tdoc["PlayerMedkitAnalytics"].AsDocument)
        {
            if (!kv.Value.IsDocument) continue;
            var md = kv.Value.AsDocument;
            var imp = md["Impacts"].IsNumber ? md["Impacts"].AsInt32 : 0;
            var heal = md["Heal"].IsNumber ? md["Heal"].AsInt64 : 0;
            medkitsByAlias[kv.Key] = (imp, heal);
        }
    }

    void SummarizeTargetedMap(BsonValue mapVal, bool isStatus)
    {
        if (!mapVal.IsDocument) return;
        foreach (var playerKv in mapVal.AsDocument)
        {
            var playerAlias = playerKv.Key;
            if (!playerKv.Value.IsDocument) continue;

            if (actionsObj[playerAlias] is not JsonArray list)
            {
                list = new JsonArray();
                actionsObj[playerAlias] = list;
            }

            foreach (var actionKv in playerKv.Value.AsDocument)
            {
                if (!uint.TryParse(actionKv.Key, out var actionId)) continue;
                if (!actionKv.Value.IsDocument) continue;
                var tad = actionKv.Value.AsDocument;

                int casts = tad["Casts"].IsNumber ? tad["Casts"].AsInt32 : 0;
                int targets = tad["Targets"].IsNumber ? tad["Targets"].AsInt32 : 0;
                int impacts = 0;
                int statusHits = 0;
                int statusMisses = 0;
                long damage = 0;
                long heal = 0;

                foreach (var targetMapKey in new[] { "PlayerAnalytics", "NameIdAnalytics" })
                {
                    if (!tad[targetMapKey].IsDocument) continue;
                    foreach (var tkv in tad[targetMapKey].AsDocument)
                    {
                        if (!tkv.Value.IsDocument) continue;
                        var aa = tkv.Value.AsDocument;
                        impacts += aa["Impacts"].IsNumber ? aa["Impacts"].AsInt32 : 0;
                        statusHits += aa["StatusHits"].IsNumber ? aa["StatusHits"].AsInt32 : 0;
                        statusMisses += aa["StatusMisses"].IsNumber ? aa["StatusMisses"].AsInt32 : 0;
                        var dmg = aa["Damage"].IsNumber ? aa["Damage"].AsInt64 : 0;
                        // Subtract self-reflect damage to match PvpStats.
                        if (!(targetMapKey == "PlayerAnalytics" && tkv.Key == playerAlias && !isStatus))
                        {
                            damage += dmg;
                        }
                        heal += aa["Heal"].IsNumber ? aa["Heal"].AsInt64 : 0;
                    }
                }

                var row = new JsonObject
                {
                    ["id"] = actionId,
                    ["casts"] = casts,
                    ["targets"] = targets,
                    ["impacts"] = impacts,
                    ["damage"] = damage,
                    ["heal"] = heal,
                    ["statusHits"] = statusHits,
                    ["statusMisses"] = statusMisses,
                };
                if (isStatus) row["isStatus"] = true;
                list.Add((JsonNode)row);
            }
        }
    }

    SummarizeTargetedMap(tdoc["PlayerTargetedActionAnalytics"], false);
    SummarizeTargetedMap(tdoc["PlayerTargetedStatusAnalytics"], true);

    // Add medkits into actions and build per-player keyCasts summary
    var allPlayerAliases = new HashSet<string>(actionsObj.Select(kv => kv.Key));
    foreach (var k in medkitsByAlias.Keys) allPlayerAliases.Add(k);
    foreach (var k in lbCountByAlias.Keys) allPlayerAliases.Add(k);

    foreach (var alias in allPlayerAliases)
    {
        if (medkitsByAlias.TryGetValue(alias, out var mk) && mk.Impacts > 0)
        {
            if (actionsObj[alias] is not JsonArray list)
            {
                list = new JsonArray();
                actionsObj[alias] = list;
            }
            list.Add((JsonNode)new JsonObject
            {
                ["id"] = 3000001,
                ["isMedkit"] = true,
                ["casts"] = mk.Impacts,
                ["targets"] = mk.Impacts,
                ["impacts"] = mk.Impacts,
                ["damage"] = 0,
                ["heal"] = mk.Heal,
                ["statusHits"] = 0,
                ["statusMisses"] = 0,
            });
        }

        int GetCasts(uint id)
        {
            if (actionsObj[alias] is not JsonArray list) return 0;
            foreach (var node in list)
            {
                if (node?["isStatus"] == null && node?["isMedkit"] == null &&
                    node?["id"]?.GetValue<uint>() == id)
                {
                    return node["casts"]?.GetValue<int>() ?? 0;
                }
            }
            return 0;
        }

        keyCastsObj[alias] = new JsonObject
        {
            ["recuperate"] = GetCasts(29711),
            ["guard"] = GetCasts(29054),
            ["purify"] = GetCasts(29056),
            ["elixir"] = GetCasts(29055),
            ["sprint"] = GetCasts(29057),
            ["medkits"] = medkitsByAlias.TryGetValue(alias, out var mk2) ? mk2.Impacts : 0,
            ["limitBreaks"] = lbCountByAlias.GetValueOrDefault(alias),
        };
    }

    // Medicine kits picked up, kept with the plugin's replay recording.
    var pickupsArray = new JsonArray();
    if (tdoc["Replay"].IsDocument)
    {
        var replay = tdoc["Replay"].AsDocument;
        var replayStart = Ms(replay["Start"]);
        if (replayStart != null && replay["Pickups"].IsArray)
        {
            foreach (var item in replay["Pickups"].AsArray)
            {
                if (!item.IsDocument) continue;
                var d = item.AsDocument;
                if (!d["Time"].IsNumber || !d["Player"].IsString) continue;
                // "First Last World"
                var parts = d["Player"].AsString.Split(' ');
                pickupsArray.Add((JsonNode)new JsonObject
                {
                    ["timestamp"] = replayStart.Value + (long)Math.Round(d["Time"].AsDouble * 1000),
                    ["player"] = string.Join(' ', parts.Take(2)),
                    ["playerWorld"] = string.Join(' ', parts.Skip(2)),
                    ["x"] = d["X"].IsNumber ? d["X"].AsDouble : 0,
                    ["z"] = d["Z"].IsNumber ? d["Z"].AsDouble : 0,
                });
            }
        }
    }

    var result = new JsonObject
    {
        ["limitBreaks"] = lbArray,
        ["kills"] = killsArray,
        ["mapEvents"] = mapEventsArray,
        ["crystalPosition"] = crystalPos,
        ["teamProgress"] = teamProgress,
        ["teamMidProgress"] = teamMidProgress,
        ["keyCasts"] = keyCastsObj,
        ["actions"] = actionsObj,
    };
    // Arena events (eruption, turbulence, pneumatic parade, heat wave,
    // sandpit creatures) for the timeline.
    string[] arenaKinds = { "Eruption", "BombCore", "Feathers", "Turbulence", "PneumaticParade", "Tsujigiri", "Onmyojutsu", "HeatWave", "Antlion", "Sabotender", "Acutender", "TatamiTwist" };
    string[] markerKinds = { "Bomb", "BombOrb", "Feather", "Tornado", "SwiftOrb", "Yojimbo", "Onmyoji", "Gold", "Antlion", "Sabotender", "Acutender", "Cast", "TrickFloor", "Flip", "GeyserCircle" };
    static string? KindName(BsonValue v, string[] names) =>
        v.IsString ? v.AsString : v.IsNumber && v.AsInt32 >= 0 && v.AsInt32 < names.Length ? names[v.AsInt32] : null;
    if (tdoc["ArenaEvents"].IsArray)
    {
        var arenaArray = new JsonArray();
        foreach (var item in tdoc["ArenaEvents"].AsArray)
        {
            if (!item.IsDocument) continue;
            var d = item.AsDocument;
            var ts = Ms(d["Timestamp"]);
            var kind = KindName(d["Kind"], arenaKinds);
            if (ts == null || kind == null) continue;
            var players = new JsonArray();
            if (d["Players"].IsArray)
            {
                foreach (var p in d["Players"].AsArray)
                {
                    // "First Last World"
                    if (p.IsString) players.Add((JsonNode)string.Join(' ', p.AsString.Split(' ').Take(2)));
                }
            }
            arenaArray.Add((JsonNode)new JsonObject
            {
                ["timestamp"] = ts.Value,
                ["kind"] = kind,
                ["players"] = players,
                ["value"] = d["Value"].IsNumber ? d["Value"].AsInt64 : 0,
            });
        }
        result["arenaEvents"] = arenaArray;
    }

    // What the arena events put on the map, kept with the plugin's replay.
    if (tdoc["Replay"].IsDocument && tdoc["Replay"].AsDocument["Markers"].IsArray)
    {
        var replay = tdoc["Replay"].AsDocument;
        var replayStart = Ms(replay["Start"]);
        var markersArray = new JsonArray();
        if (replayStart != null)
        {
            long At(BsonValue seconds) => replayStart.Value + (long)Math.Round((seconds.IsNumber ? seconds.AsDouble : 0) * 1000);
            foreach (var item in replay["Markers"].AsArray)
            {
                if (!item.IsDocument) continue;
                var d = item.AsDocument;
                var kind = KindName(d["Kind"], markerKinds);
                if (kind == null) continue;
                var marker = new JsonObject
                {
                    ["kind"] = kind,
                    // LiteDB keeps a property called Id as _id.
                    ["id"] = d["_id"].IsNumber ? d["_id"].AsInt64 : 0,
                    ["start"] = At(d["Start"]),
                    ["end"] = At(d["End"]),
                    ["x"] = d["X"].IsNumber ? d["X"].AsDouble : 0,
                    ["z"] = d["Z"].IsNumber ? d["Z"].AsDouble : 0,
                };
                if (d["Path"].IsArray)
                {
                    // time, x, z repeated; times become epoch ms.
                    var path = new JsonArray();
                    var raw = d["Path"].AsArray;
                    for (int i = 0; i + 2 < raw.Count; i += 3)
                    {
                        path.Add((JsonNode)At(raw[i]));
                        path.Add((JsonNode)(raw[i + 1].IsNumber ? raw[i + 1].AsDouble : 0));
                        path.Add((JsonNode)(raw[i + 2].IsNumber ? raw[i + 2].AsDouble : 0));
                    }
                    marker["path"] = path;
                }
                markersArray.Add((JsonNode)marker);
            }
        }
        result["markers"] = markersArray;
    }

    // Everyone's limit gauge: epoch ms and percent, repeated. Players whose
    // gauge the plugin could not read are missing.
    if (tdoc["Replay"].IsDocument && tdoc["Replay"].AsDocument["LimitGauge"].IsDocument)
    {
        var replay = tdoc["Replay"].AsDocument;
        var replayStart = Ms(replay["Start"]);
        if (replayStart != null)
        {
            var gauges = new JsonObject();
            foreach (var (alias, packed) in replay["LimitGauge"].AsDocument)
            {
                if (!packed.IsBinary) continue;
                // 3 bytes a sample: tenths of a second, then percent.
                var bytes = packed.AsBinary;
                var samples = new JsonArray();
                for (int i = 0; i + 2 < bytes.Length; i += 3)
                {
                    samples.Add((JsonNode)(replayStart.Value + (bytes[i] | bytes[i + 1] << 8) * 100L));
                    samples.Add((JsonNode)(int)bytes[i + 2]);
                }
                // "First Last World"
                gauges[string.Join(' ', alias.Split(' ').Take(2))] = samples;
            }
            result["limitGauge"] = gauges;
        }
    }

    // Left out for matches recorded before the plugin kept pickups.
    if (tdoc["Replay"].IsDocument && tdoc["Replay"].AsDocument["Pickups"].IsArray)
    {
        result["pickups"] = pickupsArray;
    }
    return result;
}
