# dark-scenes

Sáu nền động tối cho app Claude (tab Code):

| Cảnh | Khi Claude làm việc | Click |
|---|---|---|
| **Vũ trụ** | Hố đen quay nhanh, sao chổi chạy quanh ô chat | Sóng lan |
| **Biển đêm** | Sứa bơi nhanh và sáng hơn | Sóng lan |
| **Mèo neon** | Mèo gõ phím | Mèo giật mình kêu "meo" |
| **Thủy mặc** | Bút vẽ lại vầng trăng, núi gần hiện dần, thuyền lên đèn | Giọt mực loang |
| **Đồng hồ** | Bánh răng chạy nhanh, đồng hồ áp suất cạnh ô chat tăng; lỗi thì kẹt và tóe lửa | Bánh răng nhảy một nấc |
| **Tiệm mì** | Bếp đỏ lửa, khói dày; trả lời xong thì bưng ra tô mì | Sét đánh |

- Di chuột để lại vệt sáng (hoặc vệt mực), mèo nhìn theo chuột, khói dạt ra khi chuột đi qua.
- Claude làm việc thì cảnh nhanh và sáng hơn, đổi sắc theo loại công cụ. Claude nghỉ thì cảnh dịu dần, mèo ngủ sau 25 giây.
- Hình chính nằm trong khoảng trống cạnh ô chat, tự né panel trái phải; mèo ngồi sát ô chat. Cửa sổ quá hẹp thì không còn chỗ cho hình.
- Mỗi cảnh có khung tin nhắn và viền sáng ô chat riêng.
- Lệnh `/scene` mở bảng chỉnh: đổi cảnh, bộ màu, tông màu, độ đậm, sáng tối, độ mờ khung chữ, tốc độ.
- Mỗi cảnh nhớ màu riêng. Cài đặt được giữ qua các phiên.
- Âm thanh nền tắt sẵn, bật bằng nút loa trên thanh tiêu đề của phiên.

## Nối với hình nền máy tính

App `desktop-scenes` cùng bộ vẽ các cảnh này lên desktop. Mod báo cho app qua `http://localhost:47613/` (chỉ trong máy) Claude đang bận hay nghỉ, xong hay lỗi, và nhóm công cụ đang dùng. Không gửi nội dung trò chuyện hay lệnh. App không chạy thì mod bỏ qua.

Mod chỉ lưu cài đặt của chính nó trên máy, không gửi gì ra ngoài máy.
