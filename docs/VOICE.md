# Gọi và hỏi bằng giọng nói

Trạng thái: bản thử với dữ liệu mô phỏng. Chưa thử với micro thật trong phòng bệnh, chưa thử với người bệnh. Không thay thế chuông gọi điều dưỡng hay số 115.

## Ai dùng thế nào

| Tình huống | Cách gọi | Chuyện gì xảy ra |
|---|---|---|
| Người bệnh không nói được | Cắn theo mẫu, hoặc bật **Kêu 3 tiếng để gọi** | Nghe đủ 3 tiếng thì đếm ngược 5 giây rồi gọi |
| Không chạm được, muốn gọi bất cứ lúc nào | Bật **Gọi "PEEP ơi"** (ghi mẫu giọng 3 lần), rồi nói "PEEP ơi", nghe tiếng ting thì nói tiếp | Người bệnh: gọi cứu hoặc hỏi SmartBot. Người chăm: SmartBot mở ra và nghe luôn, dù đang ở tab nào |
| Người bệnh nói được ít, hoặc có người ngồi cạnh | Chạm **Nói để gọi**, nói một câu ("cứu tôi", "khát nước") | Đếm ngược 5 giây (3 giây nếu có từ nguy hiểm), rồi gọi kèm nhu cầu |
| Nói không rõ, máy không hiểu | Chạm **Nói để gọi** | Vẫn gọi, nhưng đếm ngược 10 giây để kịp dừng |
| Nói "PEEP ơi" rồi nói câu máy không hiểu | Không chạm | Máy hỏi "Bạn có cần gọi người tới giúp không?". "Có" thì gọi, "không" thì nói chuyện tiếp; im lặng hoặc vẫn không rõ thì đếm ngược 10 giây rồi gọi |
| Muốn hỏi nhiều câu | "PEEP ơi", hoặc micro trong SmartBot | Máy đáp xong tự nghe tiếp. Nói "thôi" hoặc im lặng thì dừng, tối đa 12 lượt |
| Vừa gọi bằng lời xong | Trả lời câu hỏi thêm, hoặc chạm nút | Cuộc gọi đã gửi rồi máy mới hỏi "Bạn đau ở đâu?". Câu trả lời ghi vào đúng cuộc gọi đó. Có từ nguy hiểm thì không hỏi thêm |
| Đang chờ người tới | Không cần làm gì | Máy tự báo sau 30 giây, 1, 2, 3, 5 phút...: đã chờ bao lâu, ai đã nhận. Từ phút thứ 2 nhắc cách gọi lại và 115. Tắt được bằng "Đọc to giúp tôi" |
| "Có ai tới chưa?" | Hỏi SmartBot | Trả lời theo dữ liệu trong app; không đoán bao lâu nữa tới |
| Người chăm hỏi "Hôm nay bà A gọi mấy lần?" | Hỏi SmartBot hoặc chạm nút | Đếm cuộc gọi, nhu cầu, lần chờ lâu nhất trong ngày. Tính trên điện thoại, không gửi tên ra ngoài |
| Đã gọi rồi, muốn nói thêm | Chạm **Nói bạn cần gì** | Gửi nhu cầu vào cuộc gọi đang mở, không tạo cuộc gọi thứ hai |
| Người chăm đang bận tay | Tab SmartBot, chạm micro, nói "tôi đang đến" | SmartBot hỏi lại là ca của ai, chạm một lần để nhận |
| Người chăm không nhìn màn hình | Bật **Báo bằng tiếng** | App kêu và đọc tên, phòng, nhu cầu; kêu lại mỗi phút khi chưa ai nhận |
| Điều phối viên | Chạm micro trong ô SmartBot | Hỏi bằng lời, nghe trả lời |
| Mất mạng, micro bị chặn | Nút đỏ GỌI CỨU, cắn, hoặc nhờ gọi 115 | App nói rõ lý do và chỉ sang nút đỏ |

## AI được làm gì

- Gọi cứu, gửi nhu cầu, nhận ca đều do **luật cố định** trong `apps/mobile/src/voiceIntent.ts` quyết định. Mô hình AI không được gọi hay hủy cảnh báo.
- AI (SmartBot) chỉ trả lời câu hỏi về cách dùng PEEP. Câu hỏi sức khỏe vẫn bị chặn trước khi tới mô hình.
- Máy không bao giờ nói có người đang đến khi chưa ai nhận cuộc gọi.
- Câu hỏi thêm chỉ có đáp án cố định (đau ở đầu, họng, ngực, bụng, lưng, tay chân...), không lưu lời nói tự do. Backend có thêm một ô `needDetail` cho việc này.
- Nghe nhầm thì chỉ được phép dư một cuộc gọi, không được thiếu.

## "PEEP ơi" chạy thế nào

- Máy so tiếng nói với 3 đến 5 mẫu đã ghi, ngay trên điện thoại (`wakeWord.ts`). Không mô hình, không khóa API, không gửi mạng. Mẫu lưu dưới dạng số, không nghe lại được, có nút xóa.
- Chỉ nhận người đã ghi mẫu, tối đa 4 giọng. Phát âm không rõ vẫn dùng được nếu lần nào cũng giống nhau.
- Ghi mẫu: máy tự chọn 3 lần giống nhau nhất. Một lần ho hay nói lệch chỉ tốn thêm một lần nói, không phải ghi lại từ đầu.
- Nói mà máy chưa chắc thì không mở. Nói lại trong 7 giây thì máy nhận, vì người không được nghe thường gọi lại.
- Nghe "PEEP ơi" mà không nghe được câu sau vì mất mạng hay lỗi: đếm ngược 10 giây rồi gọi cứu. Chỉ có im lặng thì bỏ qua.
- Luôn có dòng "Đang chờ PEEP ơi" trên màn hình khi micro đang mở.
- Đo lại sau lần thử giọng thật đầu tiên bị từ chối. Bộ thử là 2 giọng máy tính tiếng Anh, 48 lần nói cố ý không đều (nhanh, chậm, ngắt giữa chừng, to, nhỏ, vang), có tiếng ồn: ghi mẫu thành công 36/36 (cách cũ 15/48), nói một lần nhận 75%, trong hai lần nhận 94%. Nhận nhầm khoảng 2% câu thường, 23% câu nghe gần giống ("deep voice", "hey boy"), 0,3% khi người lạ nói đúng câu gọi. Ngưỡng được chỉnh trên chính bộ này, nên **số thật sẽ khác**. Chưa đo với nhiều người Việt thật.
- App phải đang mở, màn hình sáng. Muốn nghe khi khóa máy cần bản cài Android có dịch vụ nền; iPhone hạn chế hơn. Lựa chọn: `react-native-nitro-wakeword` (mã nguồn mở) hoặc Picovoice Porcupine (trả phí).

## Quản lý rủi ro

| Rủi ro | Cách xử lý trong app | Còn lại |
|---|---|---|
| Không nghe ra lời kêu cứu | Xét cả 4 phương án của máy nghe; không hiểu vẫn gọi sau 10 giây; nút đỏ và cách cắn luôn còn đó | Máy không nghe thấy gì thì không gọi |
| Gọi nhầm | Đếm ngược có nút dừng; sau khi gọi vẫn có khoảng hủy sẵn có | Dư cuộc gọi làm người chăm mệt; cần đo khi thử thật |
| Nghe nhầm rồi hủy mất cuộc gọi | Giọng nói không bao giờ hủy hay đóng cảnh báo | |
| Nhận nhầm ca | Phải chạm xác nhận tên | Chạm nhầm tên vẫn có thể xảy ra |
| Người nói ngọng, khó phát âm | Kêu 3 tiếng chỉ xét độ to, không cần thành lời | Người không phát ra tiếng thì dùng cách cắn |
| Ti vi, máy thở, tiếng ồn | So với nền phòng 20 giây gần nhất; cần 3 tiếng tách rời | Ho từng cơn dài hoặc cãi nhau lớn có thể gây gọi nhầm |
| Màn hình tắt, app bị đóng | Giữ màn hình sáng khi đang nghe; báo khi micro mất | Trình duyệt chạy nền không nghe được; cần app cài trên máy |
| Tự gọi 115 | Không bao giờ; chỉ hiện nút để người chạm | |
| Tự mở micro vì nghe nhầm "PEEP ơi" | Có tiếng ting và dòng báo; im lặng thì tự đóng; muốn gọi vẫn qua đếm ngược. Nếu có câu không hiểu được, máy hỏi lại trước khi đếm ngược | Câu nghe gần giống, ti vi |
| Trò chuyện kéo dài vì ti vi trả lời | Tự dừng sau 12 lượt; luôn có dòng "Đang trò chuyện" và nút dừng | Mỗi câu trong lúc đó có thể được gửi tới dịch vụ nhận giọng |
| Trong lúc trò chuyện hay máy đang nói | Từ kêu cứu vẫn đi thẳng tới đếm ngược | Kêu 3 tiếng tạm ngưng tới khi trò chuyện xong |
| Không nhận ra "PEEP ơi" | Các nút, kêu 3 tiếng và cách cắn vẫn dùng được | Phòng ồn, giọng đổi khi mệt hoặc hoảng |
| Lộ dữ liệu | PEEP không ghi, không lưu âm thanh; nhận giọng ngay trên máy khi trình duyệt có sẵn tiếng Việt; có câu nhắc đừng nói tên hay bệnh | Chrome thường gửi âm thanh tới dịch vụ của Google |
| Nói "không ai cần giúp" khi chưa tải xong | SmartBot trả lời là chưa biết chắc | |

Trước khi dùng thật: xin đồng ý của người bệnh hoặc người đại diện. Tình trạng sức khỏe và sinh trắc học thuộc nhóm dữ liệu nhạy cảm theo Luật 91/2025/QH15 và Nghị định 356/2025/NĐ-CP. Cần người có chuyên môn pháp lý xem lại phần này.

## Nguồn

- Người khó phát âm mức nặng: mọi hệ thống nhận giọng được thử đều sai trên 51% số từ (tiếng Anh, 2026): https://onlinelibrary.wiley.com/doi/10.1155/int/6065038
- Whisper bịa cả câu ở khoảng 1% đoạn ghi âm: https://dl.acm.org/doi/fullHtml/10.1145/3630106.3658996
- Tiếng ồn đông người trong nhà làm nhận giọng cấp cứu kém nhất: https://academic.oup.com/jamiaopen/article/8/6/ooaf147/8327118
- Nhận giọng trong trình duyệt, chạy trên máy hay gửi đi: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition
- Luật 91/2025/QH15: https://vbpl.vn/van-ban/chi-tiet/179252

## Bước sau: VNPT SmartVoice

Có API nhận giọng và đọc tiếng Việt. Giá niêm yết nhận giọng từ 2.100.000đ/tháng cho 3.000 phút, đọc từ 190.000đ/tháng, chưa VAT (https://vnpt-kyso.vn/vnpt-smartvoice). Cần khóa, hợp đồng xử lý dữ liệu và đi qua backend. Chỉ thay `listenOnce()` và `say()` trong `voice.ts`; luật an toàn giữ nguyên.
