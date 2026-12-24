# Dark Scenes

Sáu cảnh nền động tối cho Claude Code và cho desktop Windows, cùng chạy theo nhịp làm việc của Claude.

*Six dark, living backdrops for Claude Code and the Windows desktop that move with Claude's work. The interface is in Vietnamese.*

| Phần | Là gì |
|---|---|
| [`dark-scenes`](dark-scenes/README.md) | Plugin cho Claude Code: nền động, khung tin nhắn theo từng cảnh, bảng chỉnh `/scene` |
| [`desktop-scenes`](desktop-scenes/README.md) | App hình nền Windows: các cảnh nằm sau icon, có giờ, lịch dương, lịch âm Việt Nam |

Các cảnh: Vũ trụ, Biển đêm, Mèo neon, Thủy mặc, Đồng hồ, Tiệm mì.

## Cài plugin

Trong phiên Claude Code ở terminal:

```
/plugin install dark-scenes --marketplace manhnd76/dark-scenes
```

Hoặc từ shell:

```
claude plugin install dark-scenes --marketplace manhnd76/dark-scenes
```

Trong app Claude trên máy tính: bấm **+** cạnh ô chat, chọn **Plugins**, **Add marketplace**, nhập `manhnd76/dark-scenes`, rồi **Add plugin**.

Sau đó gõ `/scene` để mở bảng chỉnh.

## Dựng app hình nền

Cần Windows 10/11, [.NET SDK 9](https://dotnet.microsoft.com/download/dotnet/9.0) và WebView2 (Windows 11 có sẵn).

```
git clone https://github.com/manhnd76/dark-scenes
cd dark-scenes/desktop-scenes
dotnet publish -c Release -o app
app\DesktopScenes.exe
```

Hai phần chạy riêng được. Có cả hai thì plugin báo cho app biết Claude đang bận hay nghỉ, qua `localhost:47613`, chỉ trong máy và không kèm nội dung trò chuyện.
