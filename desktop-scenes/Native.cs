using System.Runtime.InteropServices;
using System.Text;

namespace DesktopScenes;

/// <summary>The few Windows calls the app needs, and how it gets behind the desktop's icons.</summary>
internal static class Native
{
    private const int GwlStyle = -16, GwlExStyle = -20;
    private const long WsChild = 0x40000000, WsPopup = 0x80000000;
    private const long ExTransparent = 0x20, ExToolWindow = 0x80, ExLayered = 0x80000, ExNoRedirection = 0x200000, ExNoActivate = 0x8000000;

    private delegate bool EnumProc(IntPtr window, IntPtr state);

    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left, Top, Right, Bottom; }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindow(string? name, string? title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string? name, string? title);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc each, IntPtr state);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder text, int max);
    [DllImport("user32.dll")] private static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern IntPtr GetWindowLongPtr(IntPtr window, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] private static extern IntPtr SetWindowLongPtr(IntPtr window, int index, IntPtr value);
    [DllImport("user32.dll", SetLastError = true)] private static extern IntPtr SetParent(IntPtr window, IntPtr parent);
    [DllImport("user32.dll")] private static extern IntPtr GetParent(IntPtr window);
    [DllImport("user32.dll")] private static extern bool SetLayeredWindowAttributes(IntPtr window, uint key, byte alpha, uint flags);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);
    [DllImport("user32.dll")] private static extern int MapWindowPoints(IntPtr from, IntPtr to, ref Point point, uint count);
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window, uint kind);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] private static extern int GetSystemMetrics(int index);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int RegisterWindowMessage(string name);
    [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr icon);

    private static string ClassOf(IntPtr window)
    {
        var text = new StringBuilder(128);
        GetClassName(window, text, text.Capacity);
        return text.ToString();
    }

    /// <summary>Puts a window between the desktop picture and the icons. False when the desktop cannot be found.</summary>
    public static bool PutBehindIcons(IntPtr window, Rectangle screen)
    {
        var progman = FindWindow("Progman", null);
        if (progman == IntPtr.Zero) return false;

        // Asks the shell for the layer a picture is drawn on, which is not there until it is asked for.
        SendMessageTimeout(progman, 0x052C, 0xD, IntPtr.Zero, 0, 1000, out _);
        SendMessageTimeout(progman, 0x052C, 0xD, 1, 0, 1000, out _);

        var icons = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        var isRaised = icons != IntPtr.Zero && (GetWindowLongPtr(progman, GwlExStyle).ToInt64() & ExNoRedirection) != 0;
        IntPtr parent, after = IntPtr.Zero;

        if (isRaised)
        {
            // Windows 11 24H2 and later: icons and picture are layers of Progman, and ours goes just under the icons.
            parent = progman;
            after = icons;
        }
        else
        {
            parent = IntPtr.Zero;
            EnumWindows((one, _) =>
            {
                if (FindWindowEx(one, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero)
                    parent = FindWindowEx(IntPtr.Zero, one, "WorkerW", null);
                return true;
            }, IntPtr.Zero);
            if (parent == IntPtr.Zero) return false;
        }

        var style = GetWindowLongPtr(window, GwlStyle).ToInt64();
        SetWindowLongPtr(window, GwlStyle, new IntPtr((style & ~WsPopup) | WsChild));
        if (isRaised)
        {
            SetWindowLongPtr(window, GwlExStyle, new IntPtr(GetWindowLongPtr(window, GwlExStyle).ToInt64() | ExLayered));
            SetLayeredWindowAttributes(window, 0, 255, 2);
        }
        SetParent(window, parent);
        if (GetParent(window) != parent) return false;

        var corner = screen.Location;
        MapWindowPoints(IntPtr.Zero, parent, ref corner, 1);
        return SetWindowPos(window, after, corner.X, corner.Y, screen.Width, screen.Height, 0x10 | 0x40);
    }

    /// <summary>Whether the desktop itself, not some program's window, is under this point.</summary>
    public static bool IsDesktopAt(Point point)
    {
        var name = ClassOf(GetAncestor(WindowFromPoint(point), 2));
        return name is "Progman" or "WorkerW";
    }

    /// <summary>True once for each press of the main mouse button since the last call.</summary>
    public static bool WasPressed()
    {
        var state = GetAsyncKeyState(GetSystemMetrics(23) != 0 ? 2 : 1);
        return (state & 1) != 0;
    }

    /// <summary>The screens whose whole working area is hidden by one window.</summary>
    public static HashSet<string> CoveredScreens(IReadOnlyList<Screen> screens)
    {
        var covered = new HashSet<string>();
        EnumWindows((window, _) =>
        {
            if (!IsWindowVisible(window) || IsIconic(window)) return true;
            var ex = GetWindowLongPtr(window, GwlExStyle).ToInt64();
            if ((ex & (ExTransparent | ExToolWindow | ExNoActivate)) != 0) return true;
            if (DwmGetWindowAttribute(window, 14, out var cloaked, 4) == 0 && cloaked != 0) return true;
            if (ClassOf(window) is "Progman" or "WorkerW" or "Shell_TrayWnd" or "Shell_SecondaryTrayWnd") return true;
            if (!GetWindowRect(window, out var r)) return true;
            foreach (var screen in screens)
            {
                var a = screen.WorkingArea;
                if (r.Left <= a.Left && r.Top <= a.Top && r.Right >= a.Right && r.Bottom >= a.Bottom) covered.Add(screen.DeviceName);
            }
            return true;
        }, IntPtr.Zero);
        return covered;
    }
}
