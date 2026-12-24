# Nền động cho Windows

App hình nền cùng bộ với mod `dark-scenes`: sáu cảnh động vẽ sau icon trên desktop, chạy theo Claude khi Claude làm việc.

Mở `DesktopScenes.exe` (tự dựng thì nằm trong `app/`). App nằm ở khay hệ thống (biểu tượng đèn lồng): bấm trái để mở bảng chỉnh, bấm phải để đổi nhanh cảnh, màn hình hoặc thoát. App không tự chạy cùng Windows.

![Cảnh Tiệm mì với giờ, lịch dương và lịch âm](https://raw.githubusercontent.com/manhnd76/dark-scenes/main/docs/images/desktop-noodle.jpg)

<img src="https://raw.githubusercontent.com/manhnd76/dark-scenes/main/docs/images/desktop-panel.png" width="320" alt="Bảng chỉnh: chọn cảnh, bộ màu, thanh kéo màu và sáng tối, màn hình, ngày giờ">

- **Cảnh:** Vũ trụ, Biển đêm, Mèo neon, Thủy mặc, Đồng hồ, Tiệm mì. Mỗi cảnh nhớ màu riêng.
- **Ngày giờ:** giờ, lịch dương, lịch âm Việt Nam (can chi, tiết khí, ngày lễ), kiểu chữ theo từng cảnh. Ở cảnh Đồng hồ, kim chạy đúng giờ thật.
- **Chuột:** di và click lên desktop trống để tương tác.
- **Theo Claude:** mod `dark-scenes` báo qua `localhost:47613` là đang bận hay nghỉ. Chỉ Claude Code có cài mod mới báo được. Không có tín hiệu thì cảnh chuyển động bình thường.
- **Tự dừng:** khi một cửa sổ che kín màn hình đó, hoặc khi khóa máy.

Cài đặt và nhật ký nằm trong thư mục `data` cạnh file exe. Muốn gỡ thì thoát app rồi xóa thư mục.

## Sửa và dựng lại

Cần .NET SDK 9 và Node. Cảnh được dịch từ `../dark-scenes/hooks/*.ts`:

    node tools/build-scenes.cjs <thư mục typescript> <file claude-code/index.d.ts của mod>
    node tools/lunar.test.cjs
    dotnet publish -c Release -o app

Thoát app trước khi dựng lại.
