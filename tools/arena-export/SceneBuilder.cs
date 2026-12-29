using System.Buffers.Binary;
using System.IO.Compression;
using System.Numerics;
using System.Text;
using System.Text.Json;
using Lumina.Data.Files;
using Lumina.Models.Models;

namespace ArenaExport;

// Writes placed models as .glb, merged into one mesh per material or, if shared,
// with one mesh per model.
public sealed class SceneBuilder(IGameFiles game, bool shared)
{
    private const int MaxTexture = 512;
    private const string Water = "water";
    private static readonly double[] WaterColor = [0.05, 0.25, 0.32, 0.5];

    private sealed class Batch
    {
        public readonly List<float> Positions = [];
        public readonly List<float> Normals = [];
        public readonly List<float> Uvs = [];
        public readonly List<byte> Colors = [];
        public readonly List<uint> Indices = [];
        public string? Texture;
        public string Group = "";
    }

    private static readonly Mesh.MeshType[] Hidden =
    [
        Mesh.MeshType.Shadow, Mesh.MeshType.TerrainShadow, Mesh.MeshType.VerticalFog, Mesh.MeshType.LightShaft,
    ];

    private readonly Dictionary<string, Batch> batches = new();
    // By batch group. Empty unless shared.
    private readonly Dictionary<string, List<Matrix4x4>> placed = new();
    private readonly Dictionary<string, string?> diffuseOf = new();

    public void Add(Model model, string path, Matrix4x4 world)
    {
        if (!shared)
        {
            Merge(model, "", world);
            return;
        }
        // Instances can't be mirrored, so mirrored placements get their own mesh.
        var mirror = world.GetDeterminant() < 0 ? Matrix4x4.CreateScale(-1, 1, 1) : Matrix4x4.Identity;
        var group = mirror.IsIdentity ? path : path + "#mirrored";
        if (!placed.TryGetValue(group, out var at))
        {
            placed[group] = at = [];
            Merge(model, group, mirror);
        }
        at.Add(mirror * world);
    }

    private void Merge(Model model, string group, Matrix4x4 world)
    {
        foreach (var mesh in Meshes(model))
        {
            if (mesh.Types.Any(Hidden.Contains)) continue;
            if (mesh.Vertices == null || mesh.Indices == null || mesh.Indices.Length == 0) continue;
            var material = mesh.Material?.MaterialPath ?? "";
            var key = $"{group}|{material}";
            if (!batches.TryGetValue(key, out var batch))
            {
                batch = new Batch { Texture = Diffuse(mesh), Group = group };
                batches[key] = batch;
            }
            var first = (uint)(batch.Positions.Count / 3);
            foreach (var v in mesh.Vertices)
            {
                var p4 = v.Position ?? Vector4.Zero;
                var p = Vector3.Transform(new Vector3(p4.X, p4.Y, p4.Z), world);
                batch.Positions.Add(p.X);
                batch.Positions.Add(p.Y);
                batch.Positions.Add(p.Z);
                var n = Vector3.TransformNormal(v.Normal ?? Vector3.UnitY, world);
                n = n.LengthSquared() > 1e-12f ? Vector3.Normalize(n) : Vector3.UnitY;
                batch.Normals.Add(n.X);
                batch.Normals.Add(n.Y);
                batch.Normals.Add(n.Z);
                var uv = v.UV ?? Vector4.Zero;
                batch.Uvs.Add(uv.X);
                batch.Uvs.Add(uv.Y);
                var c = v.Color ?? Vector4.One;
                batch.Colors.Add(ToByte(c.X));
                batch.Colors.Add(ToByte(c.Y));
                batch.Colors.Add(ToByte(c.Z));
                batch.Colors.Add(255);
            }
            // Mirrored models have flipped winding.
            var flip = world.GetDeterminant() < 0;
            for (var i = 0; i + 2 < mesh.Indices.Length; i += 3)
            {
                batch.Indices.Add(first + mesh.Indices[i]);
                batch.Indices.Add(first + mesh.Indices[flip ? i + 2 : i + 1]);
                batch.Indices.Add(first + mesh.Indices[flip ? i + 1 : i + 2]);
            }
        }
    }

    // Lumina only finds the meshes of the highest lod.
    private static IEnumerable<Mesh> Meshes(Model model)
    {
        if (model.Lod == Model.ModelLod.High) return model.Meshes;
        var lod = model.File!.Lods[(int)model.Lod];
        return Enumerable.Range(lod.MeshIndex, lod.MeshCount).Select(i => new Mesh(model, i, [Mesh.MeshType.Main]));
    }

    private static byte ToByte(float f) => (byte)Math.Clamp((int)MathF.Round(f * 255f), 0, 255);

    private string? Diffuse(Mesh mesh)
    {
        var material = mesh.Material;
        if (material == null) return null;
        var path = material.ResolvedPath ?? material.MaterialPath;
        if (string.IsNullOrEmpty(path)) return null;
        if (diffuseOf.TryGetValue(path, out var known)) return known;
        string? found = null;
        try
        {
            var mtrl = game.Get<MtrlFile>(path);
            if (mtrl != null)
            {
                var so = mtrl.FileHeader.ShaderPackageNameOffset;
                var se = Array.IndexOf(mtrl.Strings, (byte)0, so);
                var shader = Encoding.UTF8.GetString(mtrl.Strings, so, se - so);
                // Water only has normal maps.
                if (shader is "water.shpk" or "river.shpk")
                {
                    diffuseOf[path] = Water;
                    return Water;
                }
                var names = new List<string>();
                foreach (var offset in mtrl.TextureOffsets)
                {
                    var end = Array.IndexOf(mtrl.Strings, (byte)0, offset.Offset);
                    names.Add(Encoding.UTF8.GetString(mtrl.Strings, offset.Offset, end - offset.Offset));
                }
                found = names.FirstOrDefault(n => n.EndsWith("_d.tex") && !n.Contains("dummy"))
                    ?? names.FirstOrDefault(n => !n.Contains("dummy") && !n.EndsWith("_n.tex") && !n.EndsWith("_s.tex"));
                if (Environment.GetEnvironmentVariable("ARENA_DEBUG") == "1")
                {
                    Console.Error.WriteLine(
                        $"MTRL {path} | {shader} | {string.Join(",", names)} | {found}");
                }
            }
        }
        catch
        {
            // No texture.
        }
        diffuseOf[path] = found;
        return found;
    }

    // Returns the counts as a JSON fragment.
    public string Write(string file)
    {
        var bin = new MemoryStream();
        var views = new List<object>();
        var accessors = new List<object>();
        var primitives = new Dictionary<string, List<object>>();
        var materials = new List<object>();
        var textures = new List<object>();
        var images = new List<object>();
        var imageOf = new Dictionary<string, int>();
        long triangles = 0;

        int View(ReadOnlySpan<byte> data, int? target)
        {
            while (bin.Length % 4 != 0) bin.WriteByte(0);
            var offset = bin.Length;
            bin.Write(data);
            views.Add(target is { } t
                ? new { buffer = 0, byteOffset = offset, byteLength = data.Length, target = t }
                : new { buffer = 0, byteOffset = offset, byteLength = data.Length });
            return views.Count - 1;
        }

        static byte[] Floats(List<float> values)
        {
            var bytes = new byte[values.Count * 4];
            Buffer.BlockCopy(values.ToArray(), 0, bytes, 0, bytes.Length);
            return bytes;
        }

        foreach (var batch in batches.Values.Where(b => b.Indices.Count > 0))
        {
            var count = batch.Positions.Count / 3;
            triangles += batch.Indices.Count / 3;
            float[] min = [float.MaxValue, float.MaxValue, float.MaxValue];
            float[] max = [float.MinValue, float.MinValue, float.MinValue];
            for (var i = 0; i < batch.Positions.Count; i++)
            {
                min[i % 3] = Math.Min(min[i % 3], batch.Positions[i]);
                max[i % 3] = Math.Max(max[i % 3], batch.Positions[i]);
            }

            accessors.Add(new { bufferView = View(Floats(batch.Positions), 34962), componentType = 5126, count, type = "VEC3", min, max });
            var position = accessors.Count - 1;
            accessors.Add(new { bufferView = View(Floats(batch.Normals), 34962), componentType = 5126, count, type = "VEC3" });
            accessors.Add(new { bufferView = View(Floats(batch.Uvs), 34962), componentType = 5126, count, type = "VEC2" });
            accessors.Add(new { bufferView = View(batch.Colors.ToArray(), 34962), componentType = 5121, normalized = true, count, type = "VEC4" });
            var indexBytes = new byte[batch.Indices.Count * 4];
            Buffer.BlockCopy(batch.Indices.ToArray(), 0, indexBytes, 0, indexBytes.Length);
            accessors.Add(new { bufferView = View(indexBytes, 34963), componentType = 5125, count = batch.Indices.Count, type = "SCALAR" });

            int? texture = null;
            var masked = false;
            var water = batch.Texture == Water;
            if (batch.Texture != null && !water)
            {
                if (!imageOf.TryGetValue(batch.Texture, out var image))
                {
                    image = -1;
                    var png = LoadPng(batch.Texture, out masked);
                    if (png != null)
                    {
                        images.Add(new { bufferView = View(png, null), mimeType = "image/png" });
                        textures.Add(new { source = images.Count - 1, sampler = 0 });
                        image = textures.Count - 1;
                    }
                    imageOf[batch.Texture] = masked ? -2 - image : image;
                }
                if (image <= -2)
                {
                    masked = true;
                    image = -2 - image;
                }
                if (image >= 0) texture = image;
            }

            var pbr = texture is { } tex
                ? (object)new { baseColorTexture = new { index = tex }, metallicFactor = 0.0, roughnessFactor = 1.0 }
                : new { baseColorFactor = water ? WaterColor : [0.6, 0.6, 0.6, 1.0], metallicFactor = 0.0, roughnessFactor = 1.0 };
            materials.Add(water
                ? new { pbrMetallicRoughness = pbr, doubleSided = true, alphaMode = "BLEND" }
                : masked
                ? new { pbrMetallicRoughness = pbr, doubleSided = true, alphaMode = "MASK", alphaCutoff = 0.5 }
                : new { pbrMetallicRoughness = pbr, doubleSided = true, alphaMode = "OPAQUE", alphaCutoff = 0.5 });

            if (!primitives.TryGetValue(batch.Group, out var list)) primitives[batch.Group] = list = [];
            list.Add(new
            {
                attributes = new Dictionary<string, int>
                {
                    ["POSITION"] = position,
                    ["NORMAL"] = position + 1,
                    ["TEXCOORD_0"] = position + 2,
                    ["COLOR_0"] = position + 3,
                },
                indices = position + 4,
                material = materials.Count - 1,
            });
        }

        while (bin.Length % 4 != 0) bin.WriteByte(0);
        var groups = primitives.Keys.ToList();
        var nodes = groups.SelectMany((group, mesh) => shared
            ? placed[group].Select(m => (object)new { mesh, matrix = Elements(m) })
            : [new { mesh }]).ToList();
        var gltf = new Dictionary<string, object>
        {
            ["asset"] = new { version = "2.0", generator = "xivrecorder arena-export" },
            ["scene"] = 0,
            ["scenes"] = new[] { new { nodes = Enumerable.Range(0, nodes.Count) } },
            ["nodes"] = nodes,
            ["meshes"] = groups.Select(g => new { primitives = primitives[g] }),
            ["materials"] = materials,
            ["accessors"] = accessors,
            ["bufferViews"] = views,
            ["buffers"] = new[] { new { byteLength = bin.Length } },
        };
        if (images.Count > 0)
        {
            gltf["images"] = images;
            gltf["textures"] = textures;
            // Linear with mipmaps, repeating.
            gltf["samplers"] = new[] { new { magFilter = 9729, minFilter = 9987, wrapS = 10497, wrapT = 10497 } };
        }

        var json = JsonSerializer.SerializeToUtf8Bytes(gltf).ToList();
        while (json.Count % 4 != 0) json.Add((byte)' ');

        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(file))!);
        using var o = File.Create(file);
        Span<byte> u32 = stackalloc byte[4];
        void U32(uint v, Span<byte> s)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(s, v);
            o.Write(s);
        }
        U32(0x46546C67, u32);
        U32(2, u32);
        U32((uint)(12 + 8 + json.Count + 8 + bin.Length), u32);
        U32((uint)json.Count, u32);
        U32(0x4E4F534A, u32);
        o.Write(json.ToArray());
        U32((uint)bin.Length, u32);
        U32(0x004E4942, u32);
        bin.Position = 0;
        bin.CopyTo(o);

        return $"\"materials\":{materials.Count},\"textures\":{images.Count},\"triangles\":{triangles},\"bytes\":{o.Length}";
    }

    private static float[] Elements(Matrix4x4 m) =>
    [
        m.M11, m.M12, m.M13, 0, m.M21, m.M22, m.M23, 0, m.M31, m.M32, m.M33, 0, m.M41, m.M42, m.M43, 1,
    ];

    // PNG, scaled down to MaxTexture.
    private byte[]? LoadPng(string path, out bool masked)
    {
        masked = false;
        try
        {
            var tex = game.Get<TexFile>(path);
            if (tex == null) return null;
            int w = tex.Header.Width, h = tex.Header.Height;
            var bgra = tex.ImageData;
            if (bgra == null || bgra.Length < w * h * 4) return null;

            var step = 1;
            while (w / step > MaxTexture || h / step > MaxTexture) step *= 2;
            int ow = Math.Max(1, w / step), oh = Math.Max(1, h / step);
            var raw = new byte[oh * (1 + ow * 4)];
            long clear = 0;
            for (var y = 0; y < oh; y++)
            {
                var row = y * (1 + ow * 4);
                for (var x = 0; x < ow; x++)
                {
                    int b = 0, g = 0, r = 0, a = 0;
                    for (var dy = 0; dy < step; dy++)
                        for (var dx = 0; dx < step; dx++)
                        {
                            var i = ((y * step + dy) * w + x * step + dx) * 4;
                            b += bgra[i];
                            g += bgra[i + 1];
                            r += bgra[i + 2];
                            a += bgra[i + 3];
                        }
                    var n = step * step;
                    var at = row + 1 + x * 4;
                    raw[at] = (byte)(r / n);
                    raw[at + 1] = (byte)(g / n);
                    raw[at + 2] = (byte)(b / n);
                    raw[at + 3] = (byte)(a / n);
                    if (a / n < 128) clear++;
                }
            }
            // Cut-out textures (foliage, grates) have a lot of transparent
            // pixels.
            masked = clear > ow * oh / 50 && clear < (long)ow * oh * 95 / 100;
            if (!masked)
                for (var i = 0; i < oh; i++)
                    for (var x = 0; x < ow; x++)
                        raw[i * (1 + ow * 4) + 1 + x * 4 + 3] = 255;
            return Png(raw, ow, oh);
        }
        catch
        {
            return null;
        }
    }

    private static byte[] Png(byte[] filtered, int w, int h)
    {
        using var o = new MemoryStream();
        o.Write([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        var header = new byte[13];
        BinaryPrimitives.WriteUInt32BigEndian(header, (uint)w);
        BinaryPrimitives.WriteUInt32BigEndian(header.AsSpan(4), (uint)h);
        header[8] = 8;
        header[9] = 6;
        Chunk(o, "IHDR", header);
        using (var z = new MemoryStream())
        {
            using (var deflate = new ZLibStream(z, CompressionLevel.Optimal, true))
                deflate.Write(filtered);
            Chunk(o, "IDAT", z.ToArray());
        }
        Chunk(o, "IEND", []);
        return o.ToArray();
    }

    private static void Chunk(Stream o, string type, byte[] data)
    {
        Span<byte> len = stackalloc byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(len, (uint)data.Length);
        o.Write(len);
        var body = new byte[4 + data.Length];
        Encoding.ASCII.GetBytes(type, body);
        data.CopyTo(body, 4);
        o.Write(body);
        BinaryPrimitives.WriteUInt32BigEndian(len, Crc(body));
        o.Write(len);
    }

    private static readonly uint[] CrcTable = Enumerable.Range(0, 256).Select(n =>
    {
        var c = (uint)n;
        for (var k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320 ^ (c >> 1) : c >> 1;
        return c;
    }).ToArray();

    private static uint Crc(byte[] data)
    {
        var c = 0xFFFFFFFF;
        foreach (var b in data) c = CrcTable[(c ^ b) & 0xFF] ^ (c >> 8);
        return c ^ 0xFFFFFFFF;
    }
}
