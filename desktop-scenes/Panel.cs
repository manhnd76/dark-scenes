using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DesktopScenes;

/// <summary>The window with the scene buttons and the sliders.</summary>
internal sealed class ControlPanel : Form
{
    private readonly WebView2 _view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(17, 19, 24) };

    public event Action<JsonElement>? Message;

    public ControlPanel(Icon icon)
    {
        Text = "Nền động";
        Icon = icon;
        BackColor = Color.FromArgb(17, 19, 24);
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(LogicalToDeviceUnits(420), Math.Min(LogicalToDeviceUnits(960), Screen.PrimaryScreen!.WorkingArea.Height - LogicalToDeviceUnits(60)));
        MinimumSize = new Size(LogicalToDeviceUnits(360), LogicalToDeviceUnits(400));
        MaximizeBox = false;
        Controls.Add(_view);
    }

    public async Task Open(CoreWebView2Environment environment)
    {
        Show();
        await _view.EnsureCoreWebView2Async(environment);
        WebPage.Prepare(_view.CoreWebView2);
        _view.CoreWebView2.WebMessageReceived += (_, e) =>
        {
            using var message = JsonDocument.Parse(e.WebMessageAsJson);
            Message?.Invoke(message.RootElement);
        };
        _view.CoreWebView2.Navigate(WebPage.Address("panel.html"));
    }

    public void Send(object message)
    {
        if (!IsDisposed && _view.CoreWebView2 is { } core) core.PostWebMessageAsJson(JsonSerializer.Serialize(message));
    }
}
