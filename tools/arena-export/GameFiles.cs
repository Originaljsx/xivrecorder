using System.Net;
using System.Reflection;
using Lumina;
using Lumina.Data;
using Lumina.Data.Structs;

namespace ArenaExport;

public interface IGameFiles
{
    T? Get<T>(string path) where T : FileResource;
}

public sealed class InstalledFiles(GameData game) : IGameFiles
{
    public T? Get<T>(string path) where T : FileResource => game.GetFile<T>(path);
}

// Files from XIViewer's API, kept in the temp folder.
public sealed class WebFiles(string url) : IGameFiles
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromMinutes(2) };
    private readonly string cache = Path.Combine(
        Path.GetTempPath(), "arena-export", string.Concat(url.Select(c => char.IsLetterOrDigit(c) || c == '.' ? c : '_')));

    public T? Get<T>(string path) where T : FileResource
    {
        var bytes = Download(path);
        if (bytes == null) return null;
        // Lumina only fills these in for files it reads itself.
        var file = Activator.CreateInstance<T>();
        const BindingFlags any = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;
        typeof(FileResource).GetProperty("Data", any)!.SetValue(file, bytes);
        typeof(FileResource).GetProperty("Reader", any)!.SetValue(file, new LuminaBinaryReader(bytes, PlatformId.Win32));
        file.LoadFile();
        return file;
    }

    private byte[]? Download(string path)
    {
        var saved = Path.Combine(cache, path.Replace('/', '+'));
        if (File.Exists(saved)) return File.ReadAllBytes(saved);
        using var response = Http.GetAsync($"{url}/{path}/").GetAwaiter().GetResult();
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        response.EnsureSuccessStatusCode();
        var bytes = response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult();
        Directory.CreateDirectory(cache);
        File.WriteAllBytes(saved, bytes);
        return bytes;
    }
}
