// Xét từ trên xuống, lấy icon của từ khoá đầu tiên có trong tiêu đề.
const SECTION_ICONS: [keywords: string[], icon: string][] = [
  [["điểm mạnh", "ưu điểm"], "💪"],
  [["cải thiện", "điểm yếu", "nhược điểm"], "🌱"],
  [["công việc", "sự nghiệp"], "💼"],
  [["tình cảm", "tình yêu", "tình duyên"], "💖"],
  [["lời khuyên"], "🍀"],
  [["tổng quan", "tính cách"], "🔮"],
];
const DEFAULT_ICON = "✨";

/** Icon cho tiêu đề mục; null nếu tiêu đề đã có sẵn emoji. */
export function getSectionIcon(title: string): string | null {
  if (/\p{Extended_Pictographic}/u.test(title)) return null;

  // Tiếng Việt có hai cách mã hoá dấu, đưa về một dạng trước khi so sánh.
  const text = title.normalize("NFC").toLowerCase();
  const match = SECTION_ICONS.find(([keywords]) =>
    keywords.some((keyword) => text.includes(keyword)),
  );
  return match ? match[1] : DEFAULT_ICON;
}
