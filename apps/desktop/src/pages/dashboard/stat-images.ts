const statImages = [
  { keywords: ["vũ khí", "súng"], src: "/images/sung.jpg" },
  { keywords: ["trang bị", "balo"], src: "/images/balo.jpg" },
  { keywords: ["khí tài"], src: "/images/khitai.jpg" },
  { keywords: ["đạn", "ammunition"], src: "/images/dan.jpg" },
  { keywords: ["quân cụ"], src: "/images/kim.png" },
];

export function getDashboardStatImage(title: string, index = 0) {
  const normalizedTitle = title.trim().toLocaleLowerCase("vi");
  return (
    statImages.find(({ keywords }) =>
      keywords.some((keyword) => normalizedTitle.includes(keyword)),
    )?.src ?? statImages[index]?.src ?? "/images/sung.jpg"
  );
}
