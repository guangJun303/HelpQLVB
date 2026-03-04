# HelpQLVB - Phần Mềm Quản Lý Văn Bản

Phần mềm desktop Windows tích hợp với Hệ thống Quản lý văn bản và điều hành Tuyên Quang tại `https://qlvb.tuyenquang.gov.vn`.

## Tính Năng

| Tính năng | Mô tả |
|---|---|
| 🔐 Đăng nhập tự động | Điền form và đăng nhập hộ người dùng |
| 📥 Văn bản đến | Xem, tải và xử lý văn bản đến |
| 📤 Văn bản đi | Xem, tải văn bản đi |
| 🔄 Đồng bộ tự động | Sync mỗi 5 phút (tuỳ chỉnh) |
| ⬇️ Download | Tải file đính kèm với progress bar |
| ✅ Xử lý văn bản | Phê duyệt, chuyển, từ chối từ phần mềm |
| 🌐 WebView tích hợp | Xem trang QLVB ngay trong app |

## Cài Đặt & Chạy

### Yêu cầu
- Node.js 16+ 
- Windows 10/11

### Cài đặt
```bash
git clone <repo>
cd HelpQLVB
npm install
```

### Chạy phát triển
```bash
npm start
# hoặc
npm run dev    # (với DevTools)
```

### Build installer Windows
```bash
npm run build
# Output: dist/HelpQLVB Setup.exe
```

## Cách Sử Dụng

1. **Mở phần mềm** — màn hình đăng nhập hiện ra
2. **Nhập tên đăng nhập + mật khẩu** của tài khoản QLVB Tuyên Quang
3. **Click "Kết nối & Đăng nhập"** — phần mềm tự động điền và đăng nhập vào web
4. **Nếu có captcha** — hộp captcha sẽ hiển thị, nhập mã xác nhận
5. **Dashboard** — xem danh sách văn bản đến/đi được đồng bộ về
6. **Hành động**:
   - 👁️ **Xem** — mở trang chi tiết trong WebView nhúng
   - ⬇️ **Tải** — download file đính kèm về máy
   - ✅ **Xử lý** — chọn hành động (duyệt/chuyển/từ chối) và thực hiện trên web

## Cấu Trúc Dữ Liệu

Dữ liệu lưu tại: `%APPDATA%\HelpQLVB\helpqlvb_data.json`

## Lưu Ý Bảo Mật

- Mật khẩu được mã hóa base64 trước khi lưu
- Session cookies QLVB không được lưu vĩnh viễn
- Không gửi dữ liệu ra ngoài (chỉ kết nối trực tiếp với `qlvb.tuyenquang.gov.vn`)
