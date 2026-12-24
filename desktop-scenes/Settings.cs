using System.Text.Json;

namespace DesktopScenes;

internal sealed class Tone
{
    public int Hue { get; set; }
    public int Sat { get; set; }
}

internal sealed class Settings
{
    public string Scene { get; set; } = "noodle";
    public Dictionary<string, Tone> Tones { get; set; } = [];
    public int Light { get; set; } = 50;
    public int Speed { get; set; } = 50;
    public bool IsMoving { get; set; } = true;
    public bool FollowsClaude { get; set; } = true;
    public bool ShowsClock { get; set; } = true;
    public bool ShowsLunar { get; set; } = true;
    public bool RestsWhenCovered { get; set; } = true;
    public List<string> ScreensOff { get; set; } = [];

    // Beside the program, so the folder can be moved or deleted whole.
    public static string Folder { get; } = Path.Combine(AppContext.BaseDirectory, "data");
    private static string FilePath => Path.Combine(Folder, "settings.json");
    private static readonly JsonSerializerOptions Options = new() { WriteIndented = true };

    public static readonly (string Id, string Name, int Hue, int Sat)[] Scenes =
    [
        ("space", "Vũ trụ", 225, 80), ("sea", "Biển đêm", 195, 80), ("cat", "Mèo neon", 180, 85),
        ("ink", "Thủy mặc", 40, 30), ("clockwork", "Đồng hồ", 36, 75), ("noodle", "Tiệm mì", 16, 85),
    ];

    public Tone Now => Tones[Scene];

    public static Settings Load()
    {
        Settings? read = null;
        try
        {
            if (File.Exists(FilePath)) read = JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath));
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException)
        {
            Log.Write($"settings not read: {e.Message}");
        }
        return (read ?? new Settings()).Clean();
    }

    private Settings Clean()
    {
        Tones ??= [];
        ScreensOff ??= [];
        foreach (var (id, _, hue, sat) in Scenes)
        {
            if (!Tones.TryGetValue(id, out var tone) || tone is null) Tones[id] = new Tone { Hue = hue, Sat = sat };
            Tones[id].Hue = Math.Clamp(Tones[id].Hue, 0, 360);
            Tones[id].Sat = Math.Clamp(Tones[id].Sat, 0, 100);
        }
        if (!Scenes.Any(one => one.Id == Scene)) Scene = "noodle";
        Light = Math.Clamp(Light, 0, 100);
        Speed = Math.Clamp(Speed, 0, 100);
        return this;
    }

    /// <summary>Colours, light and speed as they came. The scene and the screens stay.</summary>
    public void Reset()
    {
        Tones.Clear();
        Light = 50;
        Speed = 50;
        IsMoving = true;
        Clean();
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(Folder);
            var draft = FilePath + ".new";
            File.WriteAllText(draft, JsonSerializer.Serialize(this, Options));
            File.Move(draft, FilePath, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Log.Write($"settings not saved: {e.Message}");
        }
    }
}

internal static class Log
{
    private static readonly object Gate = new();

    public static void Write(string line)
    {
        try
        {
            lock (Gate)
            {
                Directory.CreateDirectory(Settings.Folder);
                var file = new FileInfo(Path.Combine(Settings.Folder, "log.txt"));
                if (file.Exists && file.Length > 200_000) file.Delete();
                File.AppendAllText(file.FullName, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {line}{Environment.NewLine}");
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
