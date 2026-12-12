// Exports a zone's static scenery (terrain plates and placed background
// models, with their diffuse textures) from a local FFXIV install into one
// binary glTF file, for XIV Recorder's 3D match replay.
//
// Usage: arena-export <sqpack dir> <TerritoryType id> <out.glb>
//
// Nothing here ships game assets: it only converts what is already on the
// player's own disk, and the output stays in the app's local cache.
using System.Numerics;
using ArenaExport;
using Lumina;
using Lumina.Data.Files;
using Lumina.Data.Parsing.Layer;
using Lumina.Excel.Sheets;
using Lumina.Models.Models;

if (args.Length < 3)
{
    Console.Error.WriteLine("Usage: arena-export <sqpack dir> <TerritoryType id> <out.glb>");
    return 2;
}

var game = new GameData(args[0], new LuminaOptions { PanicOnSheetChecksumMismatch = false });
var zone = uint.Parse(args[1]);
var bg = game.GetExcelSheet<TerritoryType>()!.GetRow(zone).Bg.ToString();
var cut = bg.IndexOf("/level/", StringComparison.Ordinal);
if (cut < 0)
{
    Console.Error.WriteLine($"Zone {zone} has no scenery path.");
    return 3;
}
var root = "bg/" + bg[..cut];

var placements = new List<(string Path, Matrix4x4 World)>();

Matrix4x4 ToMatrix(Lumina.Data.Parsing.Common.Transformation t) =>
    Matrix4x4.CreateScale(t.Scale.X, t.Scale.Y, t.Scale.Z)
    * Matrix4x4.CreateFromQuaternion(
        Quaternion.CreateFromYawPitchRoll(t.Rotation.Y, t.Rotation.X, t.Rotation.Z))
    * Matrix4x4.CreateTranslation(t.Translation.X, t.Translation.Y, t.Translation.Z);

void Walk(IEnumerable<LayerCommon.InstanceObject> objects, Matrix4x4 parent, int depth)
{
    foreach (var o in objects)
    {
        var world = ToMatrix(o.Transform) * parent;
        switch (o.Object)
        {
            case LayerCommon.BGInstanceObject b when !string.IsNullOrEmpty(b.AssetPath):
                placements.Add((b.AssetPath, world));
                break;
            case LayerCommon.SharedGroupInstanceObject g
                when depth < 6 && !string.IsNullOrEmpty(g.AssetPath):
            {
                var sgb = game.GetFile<SgbFile>(g.AssetPath);
                if (sgb == null) break;
                foreach (var group in sgb.LayerGroups)
                    foreach (var layer in group.Layers)
                        Walk(layer.InstanceObjects, world, depth + 1);
                break;
            }
        }
    }
}

var lgb = game.GetFile<LgbFile>($"{root}/level/bg.lgb");
if (lgb != null)
    foreach (var layer in lgb.Layers)
        Walk(layer.InstanceObjects, Matrix4x4.Identity, 0);

// Terrain plates.
var tera = game.GetFile($"{root}/bgplate/terrain.tera");
if (tera != null)
{
    var d = tera.Data;
    var count = BitConverter.ToUInt32(d, 4);
    var size = BitConverter.ToUInt32(d, 8);
    for (var i = 0; i < count; i++)
    {
        var x = BitConverter.ToInt16(d, 52 + i * 4);
        var z = BitConverter.ToInt16(d, 54 + i * 4);
        placements.Add((
            $"{root}/bgplate/{i:D4}.mdl",
            Matrix4x4.CreateTranslation(size * (x + 0.5f), 0, size * (z + 0.5f))));
    }
}

var scene = new SceneBuilder(game);
var models = new Dictionary<string, Model?>();
var failed = 0;
foreach (var (path, world) in placements)
{
    if (!models.TryGetValue(path, out var model))
    {
        try
        {
            model = new Model(game, path, Model.ModelLod.High, 1);
        }
        catch
        {
            model = null;
            failed++;
        }
        models[path] = model;
    }
    if (model != null) scene.Add(model, world);
}

var stats = scene.Write(args[2]);
Console.WriteLine(
    $"{{\"zone\":{zone},\"placements\":{placements.Count},\"models\":{models.Count},\"failed\":{failed},{stats}}}");
return 0;
