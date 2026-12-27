# 01. Nhạc nền chill

## 1. Bài toán

Người dùng vào web thì nghe nhạc nhẹ, chỉnh được to nhỏ và tắt được. Mỗi lần vào web nhạc bắt đầu ở âm lượng mặc định, nhưng nếu lần trước đã tắt thì lần này vẫn im lặng.

Khó nhất là **trình duyệt chặn trang tự phát tiếng** khi người dùng chưa tương tác. Không có cách hợp lệ nào để vượt qua, nên ta phải thiết kế xoay quanh giới hạn này.

## 2. Luồng dữ liệu

Chức năng này chạy hoàn toàn ở trình duyệt, không gọi API hay database.

```text
localStorage ⇄ musicSettings ──► BackgroundMusic ──► ambientEngine ──► ambientMusic ──► loa
               (muốn gì?)        (giao diện)          (bật/tắt/to nhỏ)  (nốt nhạc)
                                      ▲                    │
                                      └── đang kêu thật? ──┘
```

Mã nằm trong `frontend/src/app/components/BackgroundMusic/`. Component được đặt ở `layout.tsx`, vì layout không bị tạo lại khi chuyển trang nên nhạc không bị ngắt.

## 3. Kiến thức trọng tâm

### Web Audio API và chính sách autoplay

**Là gì.** Web Audio API là bộ công cụ tạo và xử lý âm thanh của trình duyệt. Âm thanh đi qua các *node* nối với nhau: oscillator (tạo sóng âm) → gain (âm lượng) → filter (lọc) → loa. Tất cả nằm trong một `AudioContext`.

**Vì sao dùng ở đây.** Nhạc được sinh bằng code nên không vướng bản quyền và không phải tải file. Âm lượng chỉnh qua `GainNode` cũng chạy trên iPhone, nơi thuộc tính `audio.volume` không có tác dụng.

**Trong dự án.** Điểm mấu chốt là tách "người dùng *muốn* nghe" khỏi "nhạc *đang* kêu" (`ambientEngine.ts`):

```ts
const playing = wanted && ctx?.state === "running";
```

Khi bị chặn, `wanted` là true nhưng `state` là `"suspended"`. Component thấy vậy thì chờ lần tương tác đầu tiên rồi gọi lại `start()`.

**Lỗi thường gặp.**
- Viết `await ctx.resume()`. Khi bị chặn, promise này có thể treo mãi. Hãy nghe sự kiện `statechange`.
- Đặt âm lượng về 0 đột ngột gây tiếng lách tách. Hãy dùng `setTargetAtTime` để giảm dần.
- Dùng `setTimeout` để canh từng nốt sẽ bị lệch nhịp. Hãy lên lịch trước vài giây theo đồng hồ `ctx.currentTime`.

### `useSyncExternalStore` và hydration

**Là gì.** *Hydration* là lúc React gắn vào HTML mà server đã tạo sẵn. HTML lần đầu ở trình duyệt phải giống ở server, nếu không React báo lỗi. `useSyncExternalStore` là hook để đọc dữ liệu nằm ngoài React.

**Vì sao dùng ở đây.** Cài đặt nằm trong `localStorage`, thứ mà server không có. Hook này nhận hai hàm đọc riêng:

```ts
useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
```

Lần đầu React dùng bản của server (nhạc tắt), rồi tự chuyển sang bản của trình duyệt.

**Lỗi thường gặp.** `getSnapshot` trả về object mới ở mỗi lần gọi thì React sẽ vẽ lại vô hạn. Vì vậy store giữ lại object cũ khi không có gì thay đổi (test S9).

### Test với Vitest và mock

**Là gì.** *Mock* là vật thay thế giả cho phần khó dùng thật trong test. Vitest là công cụ chạy test, React Testing Library giúp test giao diện theo cách người dùng thấy.

**Trong dự án.** `ambientEngine.test.ts` có một `FakeAudioContext` với cờ `allowed`. Đặt `allowed = false` là mô phỏng được trình duyệt chặn phát. Fake timers giúp kiểm tra việc nhỏ dần trong 0,6 giây mà không phải chờ.

**Lỗi thường gặp.** Test pass chưa chắc đã có ích. Hãy cố tình làm sai code rồi xem test có fail không, cách này gọi là *mutation testing*. Khi làm chức năng này, nó đã lộ ra test E8 chưa bắt được lỗi rò bộ hẹn giờ.

## 4. Lựa chọn khác

- **Thẻ `<audio loop>` với file mp3:** đơn giản hơn và tốt hơn khi bạn có bản nhạc riêng, đã có quyền sử dụng. Đổi lại phải tải file, và không chỉnh được âm lượng bằng `audio.volume` trên iPhone.
- **Thư viện Tone.js:** đáng dùng khi cần nhạc phức tạp. Ở đây chỉ có vài hợp âm nên chưa cần thêm thư viện.
- **`useEffect` + `useState` để đọc `localStorage`:** chạy được, nhưng dễ gặp lỗi thứ tự effect và phải vẽ thêm một lượt.

## 5. Test case

| Mã | Tình huống | Mong đợi |
|---|---|---|
| S1–S4 | Chưa lưu, đã tắt nhạc, dữ liệu hỏng, âm lượng ngoài 0–100 | Mặc định, vẫn tắt, mặc định, bị chặn ở 0–100 |
| S5–S6 | Đổi % sang độ lớn | 0 im lặng, 100 to nhất, tăng dần theo tai người |
| S7–S9 | Lưu, báo thay đổi, snapshot | Mở lại vẫn nhớ đã tắt và âm lượng về mặc định, huỷ thì thôi báo, giữ tham chiếu |
| S10–S11 | `localStorage` bị chặn, chạy ở server | Vẫn chỉnh được, không đọc `localStorage` |
| E1–E2 | Được phép phát, bị chặn | Phát ngay, phát sau tương tác |
| E3–E4 | Tắt, tắt rồi bật lại ngay | Nhỏ dần rồi dừng, không bị dừng nhầm |
| E5–E6 | Chỉnh âm lượng lúc phát, lúc tắt | Đổi ngay, không kêu lại |
| E7–E9 | Bật nhiều lần, huỷ, không có Web Audio | Không chồng tiếng, dọn sạch, không lỗi |
| C1–C2 | Vào web, bị chặn | Phát ngay, phát khi chạm hoặc nhấn phím |
| C3 | Bị chặn và bấm đúng nút nhạc | Bật, không bật rồi tắt ngay |
| C4–C6 | Tắt, quay lại sau khi tắt, bật lại | Được ghi nhớ, không tự kêu |
| C7–C8 | Kéo thanh trượt, rời trang | Đổi âm lượng ngay, dừng nhạc |
| C9 | Nút nhấp nháy | Sáng khi phát hoặc chờ chạm, ngừng khi tắt nhạc |

Test đáng chú ý nhất là **C3**. Một cú bấm tạo ra `pointerup` rồi `click`. Nếu không loại trừ nút nhạc khỏi phần "chờ tương tác", `pointerup` bật nhạc và `click` tắt ngay, nên người dùng thấy nút bị hỏng.

## 6. Tự luyện

1. Đổi màu sắc bản nhạc: thử thay một hợp âm trong `CHORDS` hoặc đổi `CHORD_SECONDS`. Vì sao không cần sửa test nào?
2. Cho nhạc tự dừng khi người dùng chuyển sang tab khác. Viết test trước.
3. Vì sao `volumeToGain` bình phương thay vì chia cho 100?

<details>
<summary>Gợi ý</summary>

1. Test kiểm tra hành vi (có phát tiếp, không chồng tiếng), không kiểm tra nốt nào được chơi.
2. Nghe sự kiện `visibilitychange` và đọc `document.hidden`. Đừng ghi `enabled: false` vào store, vì người dùng không hề yêu cầu tắt.
3. Tai người cảm nhận độ to theo tỉ lệ. Chia thẳng cho 100 thì nửa sau thanh trượt gần như không thấy khác biệt.

</details>
