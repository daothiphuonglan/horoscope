import Markdown from "react-markdown";
import styles from "./DetailForecast.module.css";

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
            components={{ h1: "h3", h2: "h3" }}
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
