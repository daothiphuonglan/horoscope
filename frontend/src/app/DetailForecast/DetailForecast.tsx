import type { ReactNode } from "react";
import Markdown, { type Components, type ExtraProps } from "react-markdown";
import styles from "./DetailForecast.module.css";
import { getSectionIcon } from "./sectionIcon";

type HeadingNode = NonNullable<ExtraProps["node"]>;

/** Lấy phần chữ của tiêu đề, kể cả khi có chữ đậm bên trong. */
const getText = (node: HeadingNode | HeadingNode["children"][number]): string => {
  if (node.type === "text") return node.value;
  return "children" in node ? node.children.map(getText).join("") : "";
};

const SectionHeading = ({ node, children }: ExtraProps & { children?: ReactNode }) => {
  const icon = node ? getSectionIcon(getText(node)) : null;
  return (
    <h3>
      {icon && <span aria-hidden="true">{icon} </span>}
      {children}
    </h3>
  );
};

const markdownComponents: Components = {
  h1: SectionHeading,
  h2: SectionHeading,
  h3: SectionHeading,
};

interface DetailForecastProps {
  reading: string;
  /** Đang nhận thêm chữ từ server. */
  isStreaming?: boolean;
  /** Lỗi xảy ra giữa chừng (phần chữ đã nhận vẫn được giữ). */
  error?: string | null;
  onBack: () => void;
}

export const DetailForecast: React.FC<DetailForecastProps> = ({
  reading,
  isStreaming = false,
  error = null,
  onBack,
}) => {
  return (
    <section className={styles.section}>
      <div className={styles.card}>
        <h2 className={styles.title}>Kết quả tử vi của bạn</h2>
        <div
          className={`${styles.reading} ${isStreaming ? styles.streaming : ""}`}
          aria-live="polite"
          aria-busy={isStreaming}
        >
          {!reading && isStreaming && (
            <span className={styles.placeholder}>Đang luận giải lá số của bạn</span>
          )}
          {/* Bài viết do AI sinh ra: chỉ cần chữ, không hiện ảnh hay link. */}
          <Markdown
            disallowedElements={["img", "a"]}
            unwrapDisallowed
            components={markdownComponents}
          >
            {reading}
          </Markdown>
        </div>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button type="button" className={styles.backButton} onClick={onBack}>
          {isStreaming ? "Dừng & quay lại" : "Xem kết quả khác"}
        </button>
      </div>
    </section>
  );
};
