// Exports a zone's terrain and background models from a local FFXIV install to
// a .glb, for the 3D replay.
// Usage: arena-export <sqpack dir> <TerritoryType id> <out.glb>
//    or: arena-export <XIViewer file URL> <bg path> <out.glb>, without the game:
//        arena-export https://xiviewer.app/api/global/2026.11.25.0000.0000/file
//          ffxiv/pvp_xx/pvp/s5p1/level/s5p1 palaistra.glb
// --shared <x> <z> [detail] stores each model once with its placements, for the
// website. x and z are the middle of the arena. Models further than detail yalms
// (120) from it are less detailed, and the furthest are left out.
using System.Numerics;
using ArenaExport;
using Lumina;
using Lumina.Data;
using Lumina.Data.Files;
using Lumina.Data.Parsing.Layer;
using Lumina.Excel.Sheets;
using Lumina.Models.Models;

if (args.Length < 3)
{
    Console.Error.WriteLine("Usage: arena-export <sqpack dir or URL> <TerritoryType id or bg path> <out.glb>");
    return 2;
}

IGameFiles game;
var zone = args[1];
string bg;
if (args[0].StartsWith("https://"))
{
    game = new WebFiles(args[0]);
    bg = zone;
}
else
{
    var data = new GameData(args[0], new LuminaOptions { PanicOnSheetChecksumMismatch = false });
    game = new InstalledFiles(data);
    bg = data.GetExcelSheet<TerritoryType>()!.GetRow(uint.Parse(zone)).Bg.ToString();
}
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
    // The game turns around x, then y, then z.
    * Matrix4x4.CreateRotationX(t.Rotation.X)
    * Matrix4x4.CreateRotationY(t.Rotation.Y)
    * Matrix4x4.CreateRotationZ(t.Rotation.Z)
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
                var sgb = game.Get<SgbFile>(g.AssetPath);
                if (sgb == null) break;
                foreach (var group in sgb.LayerGroups)
                    foreach (var layer in group.Layers)
                        Walk(layer.InstanceObjects, world, depth + 1);
                break;
            }
        }
    }
}

var lgb = game.Get<LgbFile>($"{root}/level/bg.lgb");
if (lgb != null)
    foreach (var layer in lgb.Layers)
        Walk(layer.InstanceObjects, Matrix4x4.Identity, 0);

var tera = game.Get<FileResource>($"{root}/bgplate/terrain.tera");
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

const float Farthest = 400;
var at = Array.IndexOf(args, "--shared");
var detailed = at >= 0 && args.Length > at + 3 ? float.Parse(args[at + 3]) : 120;
var middle = at < 0 ? default : new Vector2(float.Parse(args[at + 1]), float.Parse(args[at + 2]));
var scene = new SceneBuilder(game, at >= 0);
var models = new Dictionary<(string, bool), Model?>();
var failed = 0;
foreach (var (path, world) in placements)
{
    var distance = at < 0 ? 0 : Vector2.Distance(new(world.M41, world.M43), middle);
    if (distance > Farthest) continue;
    var far = distance > detailed;
    if (!models.TryGetValue((path, far), out var model))
    {
        try
        {
            var file = game.Get<MdlFile>(path)!;
            // Lods without a mesh are unused.
            var lod = far && file.Lods[2].MeshCount > 0 ? Model.ModelLod.Low
                : far && file.Lods[1].MeshCount > 0 ? Model.ModelLod.Med
                : Model.ModelLod.High;
            model = new Model(file, lod, 1);
        }
        catch (Exception e)
        {
            Console.Error.WriteLine($"{path}: {e.Message}");
            model = null;
            failed++;
        }
        models[(path, far)] = model;
    }
    if (model != null) scene.Add(model, far ? path + "#far" : path, world);
}

var stats = scene.Write(args[2]);
Console.WriteLine(
    $"{{\"zone\":\"{zone}\",\"placements\":{placements.Count},\"models\":{models.Count},\"failed\":{failed},{stats}}}");
return 0;
