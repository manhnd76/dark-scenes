using System.Net;
using System.Text.Json;

namespace DesktopScenes;

/// <summary>Hears from the dark-scenes mod in Claude Code, on this computer only, what each session is doing.</summary>
internal sealed class ClaudeSignal : IDisposable
{
    public const int Port = 47613;
    // A busy session says so again every 20 seconds; one that has gone quiet is taken to have closed.
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(65);

    private sealed record Session(bool IsBusy, double Tint, DateTime At);
    private sealed record Note(string? Id, bool Busy, double Tint, string? Pulse, bool Bye);

    private readonly HttpListener _listener = new();
    private readonly Dictionary<string, Session> _sessions = [];
    private readonly object _gate = new();
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    /// <summary>Raised off the main thread, with "done", "error" or "none".</summary>
    public event Action<string>? Changed;
    public bool IsListening { get; private set; }
    public DateTime LastHeard { get; private set; }

    public void Start()
    {
        try
        {
            _listener.Prefixes.Add($"http://localhost:{Port}/");
            _listener.Start();
            IsListening = true;
            _ = Listen();
        }
        catch (HttpListenerException e)
        {
            Log.Write($"cannot listen for Claude on port {Port}: {e.Message}");
        }
    }

    /// <summary>Whether any session is at work, and the tint of the latest one.</summary>
    public (bool IsBusy, double Tint) Read()
    {
        lock (_gate)
        {
            var old = DateTime.UtcNow - Patience;
            foreach (var id in _sessions.Where(one => one.Value.At < old).Select(one => one.Key).ToList()) _sessions.Remove(id);
            var latest = _sessions.Values.Where(one => one.IsBusy).OrderByDescending(one => one.At).FirstOrDefault();
            return (latest is not null, latest?.Tint ?? 0);
        }
    }

    private async Task Listen()
    {
        while (_listener.IsListening)
        {
            HttpListenerContext context;
            try { context = await _listener.GetContextAsync().ConfigureAwait(false); }
            catch (Exception e) when (e is HttpListenerException or ObjectDisposedException) { return; }

            try
            {
                context.Response.StatusCode = await Take(context.Request).ConfigureAwait(false);
                context.Response.Close();
            }
            catch (Exception e) when (e is HttpListenerException or IOException or JsonException or ObjectDisposedException)
            {
                try { context.Response.Abort(); } catch (ObjectDisposedException) { }
            }
        }
    }

    private async Task<int> Take(HttpListenerRequest request)
    {
        // A web page cannot send this header here without asking first, and nothing answers it.
        if (request.HttpMethod != "POST" || request.Headers["X-Dark-Scenes"] != "1") return 403;
        if (request.ContentLength64 is < 1 or > 2000) return 413;

        using var reader = new StreamReader(request.InputStream);
        var note = JsonSerializer.Deserialize<Note>(await reader.ReadToEndAsync().ConfigureAwait(false), Web);
        if (note?.Id is not { Length: > 0 and < 80 } id) return 400;

        lock (_gate)
        {
            LastHeard = DateTime.UtcNow;
            if (!note.Bye && !_sessions.ContainsKey(id)) Log.Write($"heard from a Claude session ({_sessions.Count + 1} open)");
            if (note.Bye) _sessions.Remove(id);
            else if (_sessions.Count < 100 || _sessions.ContainsKey(id)) _sessions[id] = new Session(note.Busy, Math.Clamp(note.Tint, -1, 1), DateTime.UtcNow);
        }
        Changed?.Invoke(note.Pulse is "done" or "error" ? note.Pulse : "none");
        return 204;
    }

    public void Dispose() => _listener.Close();
}
