# Quy trình khẩn cấp

Những phần thêm vào để một cuộc gọi không bị bỏ quên sau khi đã có người bấm nhận.

## 1. "Tôi đã tới" và báo động lại

- Người chăm bấm **Tôi đang đến**, tới nơi bấm **Tôi đã tới**. Bệnh viện có nút **Đã có người tới**.
- Hết hạn mà chưa ai bấm đã tới: máy báo lại cả người chăm và bệnh viện, lặp lại tới khi có người nhận hoặc tới nơi.
- Bệnh nhân gọi lại khi ca đã có người nhận, đã có người tới, hoặc đã ghi nhận điều xe: báo lại ngay (tối đa 15 giây một lần).
- "Đã tới" không đóng ca. Chỉ nhân viên bệnh viện đóng được.
- Bệnh nhân thấy ai báo đã tới, kèm câu "Nếu chưa thấy ai, bấm GỌI LẠI".

Hạn chờ: 3 phút, hoặc 2 phút nếu khó thở / đau ngực. **Đây là con số giả định, cần bác sĩ hoặc điều dưỡng xác nhận.** Đổi bằng biến `PEEP_ARRIVAL_SECONDS` (tối thiểu 5); ca nguy hiểm lấy 2/3 số này, không quá 120 giây.

Backend: `POST /alerts/:id/arrive` (người chăm của bệnh nhân đó, hoặc nhân viên). `Alert` có thêm các trường không bắt buộc `arriveBy, arrivedAt, arrivedByUserId, realertAt, realertReason, realertCount, renewedAt`. `/me/alert` trả thêm `arrivedBy`. Sự kiện mới: `alert_realerted`, `alert_arrived`.

## 2. Ca nguy hiểm lên đầu

"Nguy hiểm" = khó thở, hoặc đau ngực (`isDangerNeed`). Đây là quy tắc cố định, không phải AI chẩn đoán. Ca này đứng đầu danh sách, có chuông riêng đi lên, và nhắc mỗi 20 giây thay vì mỗi phút khi chưa ai nhận.

## 3. Thẻ "Đọc cho 115"

Địa chỉ, còn tỉnh, còn thở, người bệnh báo gì, gọi lúc nào, bệnh nền, liên hệ. "Còn tỉnh / còn thở" do người tại chỗ chọn, chỉ nằm trên máy đó, không gửi đi. Thông tin thiếu thì ghi là thiếu. PEEP không tự gọi 115.

## 4. Kiểm tra đầu ca

Khoảng 30 giây: kết nối, pin điện thoại, cảm biến, giọng đọc, micro, chuông. Không tạo cuộc gọi, không ghi âm. iPhone không cho web đọc mức pin nên app nhắc tự nhìn.

## 5. Mất mạng vẫn gọi được

- Bấm GỌI CỨU mà không gửi được (tối đa 6 giây là biết): điện thoại tự kêu to, đọc "Có ai ở đó không? Tôi cần người giúp!", hiện nút gọi 115 và liên hệ khẩn.
- Máy gửi lại mỗi 3 giây và ngay khi có mạng. Tải lại trang không mất cuộc gọi. Quá 30 phút thì bỏ.
- Nếu máy chủ đã nhận mà câu trả lời bị rớt, cuộc gọi có thể được gửi thêm một lần, hiện là "đã gọi 2 lần".
- Máy người chăm mất kết nối quá 12 giây thì báo đỏ và đọc "Máy này không nhận được cuộc gọi". Hết phiên đăng nhập thì về trang đăng nhập kèm lý do.
- App mở được khi không có mạng nhờ bản lưu trong `sw.js`. Bản lưu chỉ có giao diện, không có dữ liệu từ máy chủ.

## 6. Báo cả khi đóng app

Web Push, bật trong app người chăm. Có cuộc gọi mới hoặc báo động lại thì máy hiện "Có người cần giúp".

- Tin gửi qua Google / Apple / Mozilla **để trống**: không tên, không phòng, không bệnh. Không thêm thư viện.
- Backend: `GET /push/key`, `POST /me/push`, `/me/push/remove`, `/me/push/test` (chỉ người chăm). Chỉ nhận địa chỉ của các dịch vụ đẩy chính thức.
- Bật lên thì máy đó giữ đăng nhập (phiên 12 giờ). Đăng xuất thì tắt và xóa.
- iPhone: phải thêm app vào màn hình chính trước.
- Biến môi trường không bắt buộc: `PEEP_VAPID_KEY` (khóa bí mật, 32 byte base64url), `PEEP_PUSH_CONTACT` (`mailto:` của nhóm).

## 7. Trang trình diễn

Dashboard thêm `?trinh-dien`: hai điện thoại và bảng điều phối thật, tự chạy 7 bước trong khoảng 2 phút, dữ liệu mô phỏng. Cần `VITE_APP_URL` lúc build dashboard và `EXPO_PUBLIC_DEMO=1` lúc build app. Mỗi lần chạy sẽ đóng cuộc gọi đang mở của bà Nguyễn Thị A.

## Rủi ro còn lại

- Thông báo khi đóng app chỉ hiện một lần, không kêu lặp lại như khi mở app, và phụ thuộc chế độ im lặng, tiết kiệm pin của máy.
- Máy chủ khởi động lại thì quên các máy đã bật thông báo, tới khi người chăm mở app lại.
- Dữ liệu nằm trong bộ nhớ máy chủ: khởi động lại thì mất cả ca lẫn đồng hồ báo lại.
- Bấm "đã tới" nhầm sẽ dừng báo lại. Bệnh nhân bấm hoặc nói để gọi lại.
