using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DesktopScenes;

/// <summary>One screen's scene: a bare window behind the icons with a web page in it.</summary>
internal sealed class Wall : Form
{
    private readonly WebView2 _view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black };
    private bool _isReady, _isRunning = true, _hadMouse;

    public Screen Screen { get; }
    public event Action<Wall>? Ready;

    public Wall(Screen screen)
    {
        Screen = screen;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        BackColor = Color.Black;
        Bounds = screen.Bounds;
        Controls.Add(_view);
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            var made = base.CreateParams;
            made.ExStyle |= 0x80 | 0x8000000; // no taskbar button, never takes the keyboard
            return made;
        }
    }

    public async Task<bool> Open(CoreWebView2Environment environment)
    {
        CreateHandle();
        if (!Native.PutBehindIcons(Handle, Screen.Bounds)) return false;
        Visible = true;
        await _view.EnsureCoreWebView2Async(environment);
        if (!Native.PutBehindIcons(Handle, Screen.Bounds)) return false;
        WebPage.Prepare(_view.CoreWebView2);
        _view.CoreWebView2.WebMessageReceived += (_, e) => Take(e.WebMessageAsJson);
        _view.CoreWebView2.ProcessFailed += (_, e) =>
        {
            Log.Write($"{Screen.DeviceName}: page process failed: {e.ProcessFailedKind}");
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) _view.CoreWebView2.Reload();
        };
        _view.CoreWebView2.Navigate(WebPage.Address("wall.html"));
        return true;
    }

    private void Take(string json)
    {
        using var message = JsonDocument.Parse(json);
        switch (message.RootElement.GetProperty("t").GetString())
        {
            case "ready":
                _isReady = true;
                Ready?.Invoke(this);
                Send(new { t = "run", on = _isRunning });
                break;
            case "fps":
                Fps = message.RootElement.GetProperty("fps").GetDouble();
                break;
            case "error":
                Log.Write($"{Screen.DeviceName}: {message.RootElement.GetProperty("text").GetString()}");
                break;
        }
    }

    public double Fps;

    public void Send(object message)
    {
        if (_isReady && !IsDisposed && _view.CoreWebView2 is { } core) core.PostWebMessageAsJson(JsonSerializer.Serialize(message));
    }

    public void Run(bool on)
    {
        if (on == _isRunning) return;
        _isRunning = on;
        Send(new { t = "run", on });
    }

    public void Mouse(Point at, bool isOnDesktop, bool isPress)
    {
        var isHere = isOnDesktop && Screen.Bounds.Contains(at);
        if (!_isRunning || (!isHere && !_hadMouse)) return;
        var x = (at.X - Screen.Bounds.Left) / (double)Screen.Bounds.Width;
        var y = (at.Y - Screen.Bounds.Top) / (double)Screen.Bounds.Height;
        Send(new { t = "mouse", on = isHere, x, y });
        if (isHere && isPress) Send(new { t = "click", x, y });
        _hadMouse = isHere;
    }
}

internal static class WebPage
{
    private const string Host = "scenes.local.example";

    public static string Address(string page) => $"https://{Host}/{page}";

    public static void Prepare(CoreWebView2 core)
    {
        core.SetVirtualHostNameToFolderMapping(Host, Path.Combine(AppContext.BaseDirectory, "web"), CoreWebView2HostResourceAccessKind.DenyCors);
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
    }
}
