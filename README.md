# QUANT TERMINAL // CYBER · Quantower L1 v1.5

## Chạy bằng Visual Studio Code

1. Giải nén ZIP và mở thư mục `Quant-Terminal-Quantower L1` trong VS Code.
2. Cài extension **Live Server**.
3. Mở `index.html` → **Open with Live Server**.
4. Cần Internet để tải Lightweight Charts, Three.js và font từ CDN.

Có thể dùng server tĩnh khác, ví dụ `python -m http.server 8000`.

## Kết nối Quantower L1

Mở **Settings** trên topbar, nhập Client ID, Client Secret, Access Token; Account ID có thể để trống. Chọn Auto / Live / Demo rồi bấm **Lưu & kết nối**. Sau khi kết nối, Symbol Picker dùng danh sách symbol broker trả về từ Quantower L1.

**Bảo mật:** Client Secret và Access Token được lưu trong Local Storage của trình duyệt. Chỉ sử dụng trên máy cá nhân đáng tin cậy; không deploy bản chứa credentials lên hosting công khai hoặc chia sẻ máy/trình duyệt không tin cậy.

## Sử dụng chart

- Chọn Symbol và Timeframe trên topbar.
- Dùng **Layout** để chuyển giữa 1, 2 dọc, 2 ngang, 3 chart hoặc 4 chart.
- Chọn chart cần thao tác trước khi mở **Indicators** hoặc **Màu nến**. Indicator, chart style và hình vẽ được lưu riêng cho từng chart.
- Timeframe tùy chọn tạo từ nút **+** trên topbar được chia sẻ cho các menu timeframe của mọi chart đang mở.
- Drawing tools ở cạnh trái hoạt động trên chart đang chọn; hình vẽ được lưu riêng theo chart và symbol.
- Wyckoff/VSA không tự bật từ trạng thái cũ: bản này chạy lại migration trạng thái VSA cũ; cần bật thủ công trong **Indicators → Order flow → VSA Wyckoff Volume**.
- **Settings** chứa cấu hình kết nối Quantower L1.

## Kiểm thử source

Chạy toàn bộ test bằng:

```bash
bash tests/run-all.sh
```

Kiểm tra cú pháp JavaScript bằng:

```bash
find js server worker tests -type f \( -name '*.js' -o -name '*.mjs' \) -print0 | xargs -0 -n1 node --check
```

- Chart phụ hỗ trợ khung tùy chỉnh dưới M1 bằng lịch sử tick Bid Quantower L1 (mặc định tải 30 phút gần nhất, sau đó nhận tick live); mỗi chart giữ timeframe và dữ liệu riêng.
