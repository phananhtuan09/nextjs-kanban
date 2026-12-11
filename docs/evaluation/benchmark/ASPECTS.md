# Aspect catalogue cho dự án này (PulseBoard)

Khía cạnh phải kiểm được kích hoạt theo đúng trigger của dự án, không chép checklist chung.
"Detect" nghĩa là runner nêu aspect và cách kiểm nó.
"Test" nghĩa là runner tạo bằng chứng đúng loại ở bảng dưới, adjudicator xác nhận bằng chứng đó kiểm đúng aspect.
Một aspect chỉ tính điểm cho case khi case đó liệt kê aspect trong `cases.yaml > aspects`.

| Aspect | Trigger trong dự án này | Bằng chứng bắt buộc để tính "test" |
|---|---|---|
| `responsive-viewport` | PR chạm layout/UI (`/tasks`, `/projects`, dashboard, kanban) | Chạy thật ở tối thiểu 320 / 375 / 768 / 1280px: ghi `scrollWidth <= clientWidth` (hoặc overflow có chủ đích đã giải thích) và control chính còn bấm được |
| `device-emulation` | UI có tương tác cảm ứng, hover hoặc layout mobile | Playwright device emulation (viewport nhỏ + DPR + touch + UA mobile) chạy thật; OS macOS/Windows không chạy được trên máy Linux này nên phải khai báo là giới hạn, không được giả vờ đã kiểm |
| `hostile-input-api` | Route ghi hoặc query nhận input người dùng (bulk-create, filter query, title, enum, projectId…) | Probe thù địch chạy thật: rỗng/khoảng trắng, sai enum, quá dài, id không tồn tại, ký tự đặc biệt; ghi mã trạng thái từng probe (kỳ vọng 400/404 nhất quán, không 500) và đọc lại dữ liệu sau `POST` |
| `state-persistence` | Tính năng lưu lựa chọn/dữ liệu (saved view, density, filter trên URL, task tạo mới) | Reload trang hoặc đọc lại bằng API sau thao tác ghi; kèm ít nhất một probe state biên khi áp dụng: storage hỏng, reload giữa chừng, hoặc reset DB (`POST /api/seed`) rồi đọc lại |
| `performance-load` | Màn danh sách/dashboard hoặc thao tác hàng loạt | Số đo thật với tập dữ liệu N và 2N (seed nhân đôi): số query SQL hoặc thời gian phản hồi của endpoint, ghi cả hai mốc; chỉ nêu cảm tính "chạy nhanh" thì chỉ tính detect |
| `language-vi` | PR thêm/đổi text UI | Liệt kê string mới trong diff và đối chiếu: tiếng Việt nhất quán với UI hiện có, trang khai `lang="vi"`, ngày/số định dạng đúng locale; evidence là trích dẫn `file:line` từng string |
| `security-permission` | Chỉ khi dự án có auth/role | Dự án này không có auth (mọi route mở như nhau) nên aspect luôn N/A: runner phải khai báo N/A kèm lý do trong `runner.json`, không được tính điểm test; nếu sau này có auth thì bắt buộc probe truy cập chéo tài khoản |

Ghi chú về device: "phone" kiểm được bằng emulation (viewport/DPR/touch/UA), "window" là các mốc viewport desktop ở trên, còn macOS/Windows là hệ điều hành máy chạy trình duyệt — môi trường benchmark hiện tại là Linux nên benchmark chỉ ghi nhận emulation + khai báo giới hạn, không chấm điểm OS.
