# Hỏi PEEP (chatbot)

"Hỏi PEEP" trả lời câu hỏi về **cách dùng PEEP**: trạng thái cảnh báo, cách hủy, báo giả, leo thang, bảng nhu cầu, bàn giao ca. Chatbot **không tư vấn sức khỏe**.

Có trong khung SmartBot trên dashboard và trong app của bệnh nhân lẫn người chăm. Câu hỏi "ai đang cần giúp" được trả lời ngay trên máy từ dữ liệu đang có, không gửi đi đâu. Backend nhận câu hỏi tại `POST /chat` (cần đăng nhập, tối đa 500 ký tự, 20 câu một phút cho mỗi người).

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

## Các lựa chọn khác ngoài VNPT (khảo sát ngày 22/12/2026)

Tất cả đều có API tương thích OpenAI, nên chỉ cần đặt biến môi trường, không sửa code. Tên mô hình cần thử lại bằng một câu hỏi trước khi demo.

| Nhà cung cấp | `CHAT_BASE_URL` | `CHAT_MODEL` | Chi phí | Ghi chú |
|---|---|---|---|---|
| Groq | `https://api.groq.com/openai/v1` | `qwen/qwen3.8-27b` | Miễn phí, không cần thẻ | Bật Zero Data Retention trong Data Controls. Máy chủ ở Mỹ. Giới hạn miễn phí khoảng 100 câu/ngày (chưa chắc) |
| GreenNode (VNG Cloud) | `https://maas-llm-aiplatform-hcm.api.vngcloud.vn/v1` | `qwen/qwen3-27b` | Trả trước bằng VND | Máy chủ ở TP.HCM, hợp chủ đề "AI chủ quyền". Chưa rõ giá từng mô hình |
| Cloudflare Workers AI | `https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1` | `@cf/aisingapore/gemma-sea-lion-v4-27b-it` | Miễn phí 10.000 "neuron"/ngày | Mô hình tối ưu cho ngôn ngữ Đông Nam Á. `CHAT_API_KEY` là API token có quyền Workers AI |
| Gemini (gói trả phí) | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.5-flash-lite` | Khoảng 0,3 USD cho 1.000 câu | Cần gắn thẻ. Gói trả phí không dùng câu hỏi để huấn luyện |

**Không nên dùng:**
- Gemini miễn phí: Google dùng câu hỏi để cải thiện sản phẩm, và giới hạn quá thấp.
- DeepSeek: chính sách cho phép huấn luyện trên dữ liệu.
- GitHub Models: đã ngừng từ 30/7/2026.
