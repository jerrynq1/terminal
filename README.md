# QUANT TERMINAL // CYBER · Quantower L1 · NQ only

## Chạy local
1. Giải nén ZIP và mở thư mục trong VS Code.
2. Dùng Live Server hoặc `python -m http.server 8000`.
3. Mở Terminal trên **cùng máy Windows** đang chạy Quantower Local Bridge. Ưu tiên `http://127.0.0.1:5500` hoặc `http://127.0.0.1:8000`.
4. Giữ Local Bridge chạy tại `127.0.0.1:8788` (WebSocket `/ws`) và `127.0.0.1:8789` (TCP).

## Kết nối market data
- Settings → **Kết nối Quantower**.
- Endpoint cố định: `ws://127.0.0.1:8788/ws`.
- Chỉ hỗ trợ symbol `NQ` từ Quantower L1 / Rithmic. Không cần API key, account hay credentials.
- Chart OHLCV được dựng từ Last Trades live; Best Bid/Ask cập nhật từ quote. Footprint Buy/Sell chỉ cộng khi aggressor side được feed cung cấp rõ ràng. Unknown side không bị đoán thành Buy/Sell.

## Giới hạn dữ liệu
- Feed hiện tại là L1 live, không có historical backfill qua WebSocket. Chart bắt đầu dựng nến từ lúc Terminal kết nối và nhận trade đầu tiên.
- Local Bridge có lưu NDJSON, nhưng bản frontend này chưa replay NDJSON tự động thành chart history.
- Không có L2/MBO/queue position; DOM depth không khả dụng.
- NQ-only không thể tạo dữ liệu cross-symbol cho SSMT/pair hoặc các phân tích yêu cầu symbol thứ hai.
- Market Statistics chỉ có thể phân tích phần dữ liệu M1 đã thu thập trong phiên trình duyệt/cache; không được coi là lịch sử đầy đủ nếu chưa có backfill.

## Kiểm thử
```bash
bash tests/run-all.sh
find js server worker tests -type f \( -name '*.js' -o -name '*.mjs' \) -print0 | xargs -0 -n1 node --check
```
