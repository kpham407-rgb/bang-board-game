import type { Metadata, Viewport } from "next";
import { Rye, Roboto_Slab } from "next/font/google";
import "./globals.css";

// Chỉ dùng cho chữ "Bang!" ở màn chờ, không phải font nền của cả app: Rye là mặt chữ
// display kiểu bảng hiệu Viễn Tây, đọc dài thì mỏi và nó không có bộ chữ tiếng Việt.
// Buộc vào biến CSS nên chỗ nào cần thì gọi qua .brand, không rò ra chỗ khác.
const rye = Rye({ weight: "400", subsets: ["latin"], display: "swap", variable: "--font-brand" });

// Font slab-serif có đầy đủ bộ chữ tiếng Việt (Ắ, Ấ, Ẩ, Ổ, ƯỢ, Đ...) cho tên lá bài và tiêu đề.
const robotoSlab = Roboto_Slab({
  subsets: ["latin", "vietnamese"],
  display: "swap",
  variable: "--font-card",
});

export const metadata: Metadata = {
  title: "Bang!",
  description: "Game bài Viễn Tây Bang! chơi online",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Bang!",
  },
};

// The 3D table is touch-driven and full-bleed: pin the scale and cover the notch.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1a1109",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${rye.variable} ${robotoSlab.variable}`}>
      <body>{children}</body>
    </html>
  );
}
