using System.Drawing.Drawing2D;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace DesktopScenes;

internal static class Program
{
    private const string Name = "DesktopScenes-6f0b";

    [STAThread]
    private static void Main()
    {
        using var only = new Mutex(true, Name, out var isFirst);
        using var knock = new EventWaitHandle(false, EventResetMode.AutoReset, Name + "-open");
        if (!isFirst)
        {
            // Opened a second time: the one that runs shows its panel.
            knock.Set();
            return;
        }
        ApplicationConfiguration.Initialize();
        Application.ThreadException += (_, e) => Log.Write(e.Exception.ToString());
        Application.Run(new App(knock));
    }
}

internal sealed class App : ApplicationContext
{
    private readonly Settings _settings = Settings.Load();
    private readonly ClaudeSignal _claude = new();
    private readonly NotifyIcon _tray;
    private readonly Icon _icon = DrawIcon();
    private readonly ShellWatch _shell = new();
    private readonly System.Windows.Forms.Timer _mouse = new() { Interval = 30 };
    private readonly System.Windows.Forms.Timer _watch = new() { Interval = 700 };
    private readonly System.Windows.Forms.Timer _save = new() { Interval = 600 };
    private readonly System.Windows.Forms.Timer _rebuild = new() { Interval = 1200 };
    private readonly System.Windows.Forms.Timer _pulseEnd = new();
    private readonly RegisteredWaitHandle _knock;
    private readonly SynchronizationContext _main;
    private readonly List<Wall> _walls = [];
    private CoreWebView2Environment? _environment;
    private ControlPanel? _panel;
    private string _pulse = "none";
    private bool _isLocked, _isBuilding, _isClosing;
    private (bool, double, string) _sent;

    public App(EventWaitHandle knock)
    {
        _main = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
        _tray = new NotifyIcon { Icon = _icon, Text = "Nền động", Visible = true, ContextMenuStrip = new ContextMenuStrip() };
        _tray.ContextMenuStrip.Opening += (_, e) => { FillMenu(); e.Cancel = false; };
        FillMenu();
        _tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) OpenPanel(); };
        _knock = ThreadPool.RegisterWaitForSingleObject(knock, (_, _) => _main.Post(_ => OpenPanel(), null), null, Timeout.Infinite, false);

        _mouse.Tick += (_, _) => FollowMouse();
        _watch.Tick += (_, _) => Watch();
        _save.Tick += (_, _) => { _save.Stop(); _settings.Save(); };
        _rebuild.Tick += async (_, _) => { _rebuild.Stop(); await Build(); };
        _pulseEnd.Tick += (_, _) => { _pulseEnd.Stop(); _pulse = "none"; SendWork(); };
        _claude.Changed += pulse => _main.Post(_ => Hear(pulse), null);
        _shell.Restarted += Rebuild;
        SystemEvents.DisplaySettingsChanged += OnDisplays;
        SystemEvents.SessionSwitch += OnSession;

        _claude.Start();
        _main.Post(async _ => await Begin(), null);
    }

    private void OnDisplays(object? sender, EventArgs e) => _main.Post(_ => Rebuild(), null);

    private void OnSession(object sender, SessionSwitchEventArgs e)
    {
        if (e.Reason == SessionSwitchReason.SessionLock) _isLocked = true;
        if (e.Reason == SessionSwitchReason.SessionUnlock) _isLocked = false;
    }

    private async Task Begin()
    {
        try
        {
            var options = new CoreWebView2EnvironmentOptions(
                "--disable-features=CalculateNativeWinOcclusion --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows");
            _environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Settings.Folder, "webview"), options);
        }
        catch (Exception e)
        {
            Log.Write(e.ToString());
            MessageBox.Show("Không mở được WebView2, thành phần của Windows dùng để vẽ cảnh.\n\n" + e.Message, "Nền động", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Quit();
            return;
        }
        await Build();
        _mouse.Start();
        _watch.Start();
    }

    private void Rebuild()
    {
        _rebuild.Stop();
        _rebuild.Start();
    }

    private async Task Build()
    {
        if (_environment is null || _isClosing) return;
        if (_isBuilding) { Rebuild(); return; }
        _isBuilding = true;
        try
        {
            foreach (var wall in _walls) wall.Dispose();
            _walls.Clear();
            foreach (var screen in Screen.AllScreens.Where(one => !_settings.ScreensOff.Contains(one.DeviceName)))
            {
                var wall = new Wall(screen);
                wall.Ready += one => { one.Send(LookOf(one)); one.Send(WorkNow()); };
                if (await wall.Open(_environment))
                {
                    _walls.Add(wall);
                    Log.Write($"{screen.DeviceName}: scene is behind the icons");
                }
                else
                {
                    wall.Dispose();
                    Log.Write($"{screen.DeviceName}: could not get behind the icons");
                    _tray.ShowBalloonTip(6000, "Nền động", $"Không gắn được cảnh lên {NameOf(screen)}. Thử thoát rồi mở lại app.", ToolTipIcon.Warning);
                }
            }
        }
        catch (Exception e)
        {
            Log.Write(e.ToString());
        }
        finally
        {
            _isBuilding = false;
        }
        SendState();
    }

    private object LookOf(Wall wall) => new
    {
        t = "look",
        scene = _settings.Scene,
        hue = _settings.Now.Hue,
        sat = _settings.Now.Sat,
        light = _settings.Light,
        speed = _settings.Speed,
        moving = _settings.IsMoving,
        clock = _settings.ShowsClock,
        lunar = _settings.ShowsLunar,
        // The ground of the scene, a little over the taskbar, in the page's own pixels.
        floor = (wall.Screen.Bounds.Bottom - wall.Screen.WorkingArea.Bottom) * 96.0 / wall.DeviceDpi + 12,
    };

    private object WorkNow()
    {
        var (isBusy, tint, pulse) = _sent;
        return new { t = "work", busy = isBusy ? 1 : 0, tint, pulse = pulse == "done" ? 1 : 0, error = pulse == "error" ? 1 : 0 };
    }

    private void Hear(string pulse)
    {
        if (pulse != "none" && _settings.FollowsClaude)
        {
            _pulse = pulse;
            _pulseEnd.Stop();
            _pulseEnd.Interval = pulse == "done" ? 1400 : 2600;
            _pulseEnd.Start();
        }
        SendWork();
    }

    private void SendWork()
    {
        var (isBusy, tint) = _settings.FollowsClaude ? _claude.Read() : (false, 0);
        var now = (isBusy, tint, _settings.FollowsClaude ? _pulse : "none");
        if (now == _sent) return;
        _sent = now;
        foreach (var wall in _walls) wall.Send(WorkNow());
        SendClaude();
    }

    private void FollowMouse()
    {
        var isPress = Native.WasPressed();
        if (_walls.Count == 0) return;
        var at = Cursor.Position;
        var isOnDesktop = Native.IsDesktopAt(at);
        foreach (var wall in _walls) wall.Mouse(at, isOnDesktop, isPress);
    }

    private void Watch()
    {
        SendWork();
        var covered = _settings.RestsWhenCovered ? Native.CoveredScreens(_walls.Select(one => one.Screen).ToList()) : [];
        foreach (var wall in _walls) wall.Run(!_isLocked && !covered.Contains(wall.Screen.DeviceName));
    }

    private void Changed()
    {
        foreach (var wall in _walls) wall.Send(LookOf(wall));
        SendState();
        _save.Stop();
        _save.Start();
    }

    private static string NameOf(Screen screen) =>
        $"Màn hình {Array.FindIndex(Screen.AllScreens, one => one.DeviceName == screen.DeviceName) + 1}{(screen.Primary ? " (chính)" : "")}";

    private void SendState() => _panel?.Send(new
    {
        t = "state",
        scene = _settings.Scene,
        hue = _settings.Now.Hue,
        sat = _settings.Now.Sat,
        light = _settings.Light,
        speed = _settings.Speed,
        moving = _settings.IsMoving,
        follow = _settings.FollowsClaude,
        cover = _settings.RestsWhenCovered,
        clock = _settings.ShowsClock,
        lunar = _settings.ShowsLunar,
        screens = Screen.AllScreens.Select(one => new { id = one.DeviceName, name = $"{NameOf(one)}, {one.Bounds.Width}×{one.Bounds.Height}", on = !_settings.ScreensOff.Contains(one.DeviceName) }),
    });

    private void SendClaude() => _panel?.Send(new
    {
        t = "claude",
        text = !_settings.FollowsClaude ? "Đang tắt"
            : !_claude.IsListening ? $"Không nghe được Claude: cổng {ClaudeSignal.Port} đang bị app khác dùng"
            : _sent.Item1 ? "Claude đang làm việc"
            : _claude.LastHeard == default ? "Chưa nhận tín hiệu nào từ Claude"
            : "Claude đang nghỉ",
    });

    private void SetScreen(string id, bool isOn)
    {
        _settings.ScreensOff.Remove(id);
        if (!isOn) _settings.ScreensOff.Add(id);
        Changed();
        Rebuild();
    }

    private void SetFollow(bool isOn)
    {
        _settings.FollowsClaude = isOn;
        SendWork();
        SendClaude();
        Changed();
    }

    private void Take(JsonElement m)
    {
        switch (m.GetProperty("t").GetString())
        {
            case "ready": SendState(); SendClaude(); break;
            case "scene": SetScene(m.GetProperty("id").GetString()); break;
            case "tone":
                _settings.Now.Hue = Math.Clamp(m.GetProperty("hue").GetInt32(), 0, 360);
                _settings.Now.Sat = Math.Clamp(m.GetProperty("sat").GetInt32(), 0, 100);
                Changed();
                break;
            case "level":
                var value = m.GetProperty("value").GetInt32();
                switch (m.GetProperty("key").GetString())
                {
                    case "hue": _settings.Now.Hue = Math.Clamp(value, 0, 360); break;
                    case "sat": _settings.Now.Sat = Math.Clamp(value, 0, 100); break;
                    case "light": _settings.Light = Math.Clamp(value, 0, 100); break;
                    case "speed": _settings.Speed = Math.Clamp(value, 0, 100); break;
                }
                Changed();
                break;
            case "screen": SetScreen(m.GetProperty("id").GetString() ?? "", m.GetProperty("on").GetBoolean()); break;
            case "follow": SetFollow(m.GetProperty("on").GetBoolean()); break;
            case "cover": _settings.RestsWhenCovered = m.GetProperty("on").GetBoolean(); Changed(); break;
            case "clock": _settings.ShowsClock = m.GetProperty("on").GetBoolean(); Changed(); break;
            case "lunar": _settings.ShowsLunar = m.GetProperty("on").GetBoolean(); Changed(); break;
            case "moving": _settings.IsMoving = m.GetProperty("on").GetBoolean(); Changed(); break;
            case "reset": _settings.Reset(); Changed(); break;
        }
    }

    private void SetScene(string? id)
    {
        if (!Settings.Scenes.Any(one => one.Id == id)) return;
        _settings.Scene = id!;
        Changed();
    }

    private async void OpenPanel()
    {
        if (_environment is null) return;
        if (_panel is { IsDisposed: false })
        {
            if (_panel.WindowState == FormWindowState.Minimized) _panel.WindowState = FormWindowState.Normal;
            _panel.Activate();
            return;
        }
        try
        {
            var panel = _panel = new ControlPanel(_icon);
            panel.Message += Take;
            panel.FormClosed += (_, _) => { if (_panel == panel) _panel = null; };
            await panel.Open(_environment);
            panel.Activate();
        }
        catch (Exception e)
        {
            Log.Write(e.ToString());
        }
    }

    private void FillMenu()
    {
        var items = _tray.ContextMenuStrip!.Items;
        items.Clear();
        items.Add("Mở bảng chỉnh", null, (_, _) => OpenPanel());
        items.Add(new ToolStripSeparator());
        foreach (var (id, name, _, _) in Settings.Scenes)
            items.Add(new ToolStripMenuItem(name, null, (_, _) => SetScene(id)) { Checked = id == _settings.Scene });
        items.Add(new ToolStripSeparator());
        foreach (var screen in Screen.AllScreens)
        {
            var isOn = !_settings.ScreensOff.Contains(screen.DeviceName);
            items.Add(new ToolStripMenuItem(NameOf(screen), null, (_, _) => SetScreen(screen.DeviceName, !isOn)) { Checked = isOn });
        }
        items.Add(new ToolStripSeparator());
        items.Add(new ToolStripMenuItem("Theo Claude", null, (_, _) => SetFollow(!_settings.FollowsClaude)) { Checked = _settings.FollowsClaude });
        items.Add(new ToolStripMenuItem("Hiện ngày giờ", null, (_, _) => { _settings.ShowsClock = !_settings.ShowsClock; Changed(); }) { Checked = _settings.ShowsClock });
        items.Add(new ToolStripMenuItem("Dừng chuyển động", null, (_, _) => { _settings.IsMoving = !_settings.IsMoving; Changed(); }) { Checked = !_settings.IsMoving });
        items.Add(new ToolStripSeparator());
        items.Add("Thoát", null, (_, _) => Quit());
    }

    private void Quit()
    {
        if (_isClosing) return;
        _isClosing = true;
        foreach (var timer in new[] { _mouse, _watch, _save, _rebuild, _pulseEnd }) timer.Dispose();
        _settings.Save();
        SystemEvents.DisplaySettingsChanged -= OnDisplays;
        SystemEvents.SessionSwitch -= OnSession;
        _knock.Unregister(null);
        _claude.Dispose();
        _shell.DestroyHandle();
        _panel?.Close();
        foreach (var wall in _walls) wall.Dispose();
        _tray.Visible = false;
        _tray.Dispose();
        ExitThread();
    }

    /// <summary>A lantern: the noodle stall's own.</summary>
    private static Icon DrawIcon()
    {
        using var bitmap = new Bitmap(32, 32);
        using (var g = Graphics.FromImage(bitmap))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            using var paper = new LinearGradientBrush(new Rectangle(2, 5, 28, 22), Color.FromArgb(255, 150, 80), Color.FromArgb(214, 48, 36), 90f);
            using var dark = new SolidBrush(Color.FromArgb(40, 24, 20));
            using var rib = new Pen(Color.FromArgb(90, 60, 10, 10), 1.4f);
            g.FillEllipse(paper, 3, 5, 26, 22);
            g.DrawLine(rib, 5, 12, 27, 12);
            g.DrawLine(rib, 3, 16, 29, 16);
            g.DrawLine(rib, 5, 20, 27, 20);
            g.FillRectangle(dark, 10, 2, 12, 4);
            g.FillRectangle(dark, 10, 26, 12, 4);
        }
        var handle = bitmap.GetHicon();
        try { using var borrowed = Icon.FromHandle(handle); return (Icon)borrowed.Clone(); }
        finally { Native.DestroyIcon(handle); }
    }
}

/// <summary>Knows when Explorer has started again, which takes everything on the desktop with it.</summary>
internal sealed class ShellWatch : NativeWindow
{
    private readonly int _message = Native.RegisterWindowMessage("TaskbarCreated");
    public event Action? Restarted;

    public ShellWatch() => CreateHandle(new CreateParams { Caption = "DesktopScenes shell watch" });

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == _message) Restarted?.Invoke();
        base.WndProc(ref m);
    }
}
