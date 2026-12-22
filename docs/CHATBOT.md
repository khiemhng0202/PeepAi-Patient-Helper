# Hỏi PEEP (chatbot)

"Hỏi PEEP" trả lời câu hỏi về **cách dùng PEEP**: trạng thái cảnh báo, cách hủy, báo giả, leo thang, bảng nhu cầu, bàn giao ca. Chatbot **không tư vấn sức khỏe**.

Có trên dashboard (mục "Hỏi đáp") và app người chăm. Backend nhận câu hỏi tại `POST /chat` (cần đăng nhập, tối đa 500 ký tự, 20 câu một phút cho mỗi người).

## Cách trả lời

1. **Lọc câu hỏi sức khỏe trước.** Câu hỏi có từ như thuốc, liều, triệu chứng, khó thở, đau ngực… nhận câu trả lời cố định: "báo điều dưỡng hoặc gọi 115". Bước này chạy trước mọi mô hình, nên không phụ thuộc vào AI.
2. **Mô hình (nếu có cấu hình).** Chỉ gửi câu hỏi và nội dung hướng dẫn. Không gửi tên, vị trí hay dữ liệu của bệnh nhân.
3. **Hướng dẫn cài sẵn** (`apps/backend/src/chat/faq.ts`). Dùng khi chưa có mô hình, hoặc mô hình lỗi hay quá 8 giây. Không cần key nào.

Bản demo trên Render hiện chạy bằng hướng dẫn cài sẵn, chưa dùng mô hình nào.

## Bật mô hình (VNPT hoặc dịch vụ tương thích OpenAI)

Đặt các biến môi trường cho dịch vụ backend trên Render, **không ghi vào code**:

| Biến | Ý nghĩa |
|---|---|
| `CHAT_BASE_URL` | Địa chỉ gốc của API, ví dụ do ban tổ chức VNPT cấp. Backend gọi `<CHAT_BASE_URL>/chat/completions` |
| `CHAT_API_KEY` | Key, gửi dạng `Authorization: Bearer …` |
| `CHAT_MODEL` | Tên mô hình |
| `CHAT_TOKEN_ID`, `CHAT_TOKEN_KEY` | Tùy chọn, nếu cổng VNPT đòi thêm hai header này |
| `CHAT_PROVIDER` | Tùy chọn, tên hiển thị trong log (mặc định `vnpt`) |

Thiếu một trong ba biến đầu thì backend dùng hướng dẫn cài sẵn. Khi chạy, log ghi rõ đang dùng chế độ nào.

**Lưu ý:** chưa tìm thấy tài liệu API công khai của VNPT SmartBot / VNPT LLM. Cần hỏi ban tổ chức hackathon: địa chỉ endpoint, cách xác thực, và key cho Track 1. VNPT giới thiệu nền tảng GenAI của họ "tương thích OpenAI", nên dự kiến không cần sửa code, nhưng phải thử lại khi có key.

## Thêm hoặc sửa câu trả lời

Sửa `FAQ` trong `apps/backend/src/chat/faq.ts`. Mỗi mục gồm:

- `keys`: từ khóa viết không dấu;
- `q`: câu hỏi mẫu;
- `a`: câu trả lời.

Chỉ viết về cách dùng sản phẩm. Không viết về bệnh hay cách xử trí. Chạy test bằng `pnpm --filter @peep/backend test`.
