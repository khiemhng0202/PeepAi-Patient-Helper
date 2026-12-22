# Sản phẩm tương tự và khoảng trống PEEP lấp

Khảo sát ngày 22/12/2026, chỉ dùng nguồn công khai. Số liệu do nhà sản xuất hoặc bên cạnh tranh đưa ra được ghi rõ là như vậy.
PEEP là **bản thử nghiệm hỗ trợ giao tiếp, không phải thiết bị y tế**. PEEP không thay chuông gọi điều dưỡng hay số 115.

## Đã có những gì

| Nhóm | Ví dụ | Cách bấm gọi | Ai nhận | Thiếu sót đã ghi nhận |
|---|---|---|---|---|
| Chuông gọi điều dưỡng | Rauland Responder 5, Hillrom/Baxter Voalte | Dây bấm tay | Chỉ nhân viên viện | Cần tay. FDA đã thu hồi vì lỗi phần mềm có thể làm chậm cảnh báo (Voalte, 10/2026) và vì cảnh báo không tới trạm từ xa (giường Centrella qua Responder 5) |
| Công tắc thở, chạm nhẹ | Sip-and-puff, Voxello noddle | Thổi/hút, cử động nhỏ | Chỉ nhân viên viện | Phải lắp tại giường. Không báo người nhà. Giá chỉ báo khi hỏi |
| Bảng giao tiếp ICU | Vidatak EZ Board, SCCM Patient Communicator | Chỉ tay, chạm | Không ai: chỉ để trò chuyện | Cần tay. Bảng rối mắt. Mẫu tìm được không có tiếng Việt |
| Theo dõi ánh mắt | Tobii Dynavox, EyeControl-Med | Nhìn | Màn hình tại giường | Một bên cạnh tranh nói giá tới 14.000 USD. Phải hiệu chỉnh lại khi người dùng cử động. Dùng lâu thì mỏi |
| Lưỡi, hàm, cơ (EMG) | Augmental MouthPad (1.400 USD), ClenchClick, Bitey | Lưỡi, nghiến răng | Máy tính | Là thiết bị điều khiển máy tính, không phải hệ cảnh báo. Báo giả nhiều nếu không hiệu chỉnh |
| Nút khẩn cấp cá nhân | Life Alert, Medical Guardian, Apple Watch | Nút đeo cổ, phát hiện té ngã | Tổng đài, người nhà | Cần tay hoặc phải té ngã. Báo giả. Phí tháng 30–99 USD |
| Việt Nam | Đồng hồ SOS, BiboWatch/MyKID, ứng dụng đặt người chăm | Nút bấm | Số gọi cài sẵn | Làm cho trẻ em hoặc để đặt dịch vụ. Không có sản phẩm cho người không nói, không cử động tay |
| Giao diện não–máy (BCI) | Cognixion, Synchron | Sóng não | Thiết bị | Đang thử lâm sàng. Bản cho nghiên cứu từ 25.000 USD |

## Khoảng trống chung

1. Hầu hết đều cần dùng tay.
2. Bệnh viện và gia đình là hai hệ riêng.
3. Lỗi im lặng: cả hai vụ thu hồi của FDA nêu trên đều là cảnh báo không tới hoặc tới chậm.
4. Báo giả nhiều: một tổng quan ghi 72–99% cảnh báo lâm sàng là báo giả.
5. Đắt, phải lắp đặt và hiệu chỉnh bởi chuyên gia.
6. Cuộc gọi chỉ có nghĩa "đến đây", không nói bệnh nhân cần gì.
7. Không có tiếng Việt.
8. Người gọi không biết đã có ai nhận chưa.
9. Không ghi lại kết quả để rút kinh nghiệm.

## PEEP đã làm gì cho từng khoảng trống

| Khoảng trống | Trong PEEP | Trạng thái |
|---|---|---|
| 1. Cần dùng tay | Gọi bằng mẫu cắn, chọn nhu cầu bằng một lần cắn trên bảng quét | Có, cảm biến đang mô phỏng |
| 2. Hai hệ riêng | Một cảnh báo tới cả người chăm và bảng điều phối. Leo thang khi không ai nhận | Có từ trước |
| 3. Lỗi im lặng | Báo mất kết nối và pin yếu. Bảng điều phối nói rõ khi dữ liệu cũ. Chuông nhắc lại mỗi phút nếu ca khẩn chưa ai nhận | Có |
| 4. Báo giả | Cho bệnh nhân hủy trong vài giây. Bộ đề xuất chọn mẫu ít báo giả. Bản bàn giao nêu bệnh nhân có từ 2 lần báo giả để bác sĩ xem lại, không tự đổi mẫu | Có |
| 6. Không nói cần gì | Bảng 8 nhu cầu (đau, khó thở, khát, đổi tư thế, vệ sinh, nóng lạnh, sợ, khác). Nhu cầu hiện trên hàng đợi, bảng chi tiết và app người chăm | Mới |
| 7. Tiếng Việt | Giao diện tiếng Việt. Bảng điều phối đọc to cuộc gọi bằng giọng tiếng Việt có sẵn trên máy, không gửi dữ liệu ra ngoài | Mới |
| 8. Người gọi không biết | App bệnh nhân hiện từng bước: đã gửi, đã báo, có người nhận, đã xử lý | Mới |
| 9. Không ghi kết quả | Tổng kết ca: số cuộc gọi, trung vị thời gian đến lúc có người nhận, báo giả. Bản bàn giao chép được. Chỉ đếm, không dùng AI tạo sinh | Mới |

## Việc nên làm tiếp (cần quyết định của nhóm)

- **Đọc to bằng VNPT SmartVoice** thay giọng của trình duyệt. Cần API key, và phải xem xét việc gửi tên bệnh nhân ra ngoài.
- **Tin nhắn dự phòng qua Zalo OA hoặc SMS** khi thông báo đẩy không tới. Cần đối tác.
- **Hiệu chỉnh 2 phút** cho từng bệnh nhân, đo số báo giả mỗi giờ. Cần dữ liệu cảm biến thật.
- **Thang leo thang riêng từng bệnh nhân**: người nhà, rồi người nhà thứ hai, rồi khoa. Cần sửa backend.
- **Màn hình đồng ý và quyền riêng tư** theo Luật 91/2025/QH15 và Nghị định 356/2025.

## Nguồn chính

- FDA thu hồi Voalte Nurse Call: https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfRES/res.cfm?id=223069
- FDA thu hồi giường Centrella / Responder 5: https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfRes/res.cfm?id=210140
- Voxello noddle: https://seed.nih.gov/sites/default/files/2022-07/IowaAdaptive_Speech%20Generating%20Device%20Helps%20ICU%20Patients%20Communicate%20with%20Caregivers.pdf
- Giá và hiệu chỉnh eye-gaze, theo tài liệu của một bên cạnh tranh: https://cdn.clinicaltrials.gov/large-docs/29/NCT02891629/Prot_000.pdf
- EyeControl-Med, thử nghiệm 15 bệnh nhân: https://www.pubmed.gov/37348187/
- Vidatak: https://cdn.clinicaltrials.gov/large-docs/76/NCT02921776/Prot_SAP_002.pdf
- Augmental MouthPad: https://hothardware.com/news/augmentals-1400-mouthpad-turns-your-tongue-into-a-pc-mouse
- Life Alert, Medical Guardian: https://www.ncoa.org/adviser/medical-alert-systems/life-alert-review/
- Apple Watch, phát hiện té ngã: https://support.apple.com/en-au/guide/watch/apd34c409704
- Cognixion: https://clinicaltrials.gov/study/NCT06810219
- Báo giả 72–99%: https://www.ncbi.nlm.nih.gov/books/NBK555522/
- Bệnh nhân ICU thở máy có thể giao tiếp: https://news.osu.edu/more-than-half-of-icu-patients-on-ventilators-have-the-ability-to-communicate/
- Thiếu nhân lực chăm sóc tại nhà ở Việt Nam: https://nhandan.vn/thieu-nhan-luc-cham-soc-nguoi-cao-tuoi-tai-nha-post979420.html
