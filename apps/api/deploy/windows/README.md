# Cai backend tren Windows

## Yeu cau

- Windows 10/11 hoac Windows Server 64-bit.
- Node.js 22 LTS 64-bit da cai dat va co trong `PATH`.
- PostgreSQL da chay tren may nay.

## Cai dat lan dau

1. Giai nen goi backend vao mot thu muc co dinh, vi du `C:\QuanLyKhiTai\backend`.
2. Trong thu muc backend, copy `.env.example` thanh `.env`.
3. Sua `DATABASE_URL` theo user, mat khau va ten database PostgreSQL tren may. Tao database `quanlykhitai` truoc trong pgAdmin neu chua co.
4. Tao secret ngau nhien bang lenh:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

   Dan ket qua vao `JWT_SECRET` trong `.env`. Khong chia se hoac dua file `.env` vao source control.
5. Mo thu muc backend, chay `migrate.bat` de tao/cap nhat schema.
6. Chay `start.bat`. Cua so nay can mo trong luc su dung ung dung; dong cua so se dung backend.
7. Mo ung dung desktop tren cung may. Backend mac dinh lang nghe cong `3000`.

Neu dung ImageKit cho tai len anh, dien cac bien `IMAGEKIT_*` trong `.env`. Neu khong, co the de trong.

## Cap nhat backend

Sao luu database, giai nen ban ZIP moi de thay cac file ung dung (giu lai `.env` cu), sau do chay `migrate.bat` va `start.bat`.
