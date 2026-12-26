"use client";

import React, { useEffect, useRef, useState } from "react";
import Input, { InputType } from "../components/Input/Input";
import { DetailForecast } from "../DetailForecast/DetailForecast";
import styles from "./InputData.module.css";

const STREAM_URL = "http://localhost:3001/horoscope/stream";
const DEFAULT_ERROR = "Không thể tạo kết quả tử vi lúc này";

type StreamEvent = { event: string; data: { text?: string; message?: string } };

/** Đọc response Server-Sent Events, gọi onEvent cho từng sự kiện. */
async function readEventStream(
    response: Response,
    onEvent: (e: StreamEvent) => void,
) {
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";

    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;

        // Mỗi sự kiện SSE kết thúc bằng một dòng trống.
        let boundary: number;
        while ((boundary = buffer.indexOf("\n\n")) !== -1) {
            const raw = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);

            let event = "message";
            let data = "";
            for (const line of raw.split("\n")) {
                if (line.startsWith("event:")) event = line.slice(6).trim();
                else if (line.startsWith("data:")) data += line.slice(5).trim();
            }
            if (data) onEvent({ event, data: JSON.parse(data) });
        }
    }
}

export const InputData: React.FC = () => {
    const lastPayloadRef = useRef("");
    const submittingRef = useRef(false);
    const abortRef = useRef<AbortController | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [reading, setReading] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Rời trang thì huỷ stream đang chạy.
    useEffect(() => () => abortRef.current?.abort(), []);

    async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault();

        const formData = new FormData(e.currentTarget);
        const data = {
            name: String(formData.get("name") ?? ""),
            birthDate: String(formData.get("birthDate") ?? ""),
            birthTime: String(formData.get("birthTime") ?? ""),
            birthPlace: String(formData.get("birthPlace") ?? ""),
        };
        const payloadKey = JSON.stringify(data);

        if (submittingRef.current || payloadKey === lastPayloadRef.current) {
            return;
        }

        submittingRef.current = true;
        setIsSubmitting(true);
        setError(null);
        // Chuyển sang trang kết quả ngay lập tức (hiện trạng thái đang viết).
        setReading("");

        const controller = new AbortController();
        abortRef.current = controller;
        let gotText = false;

        try {
            const response = await fetch(STREAM_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
                signal: controller.signal,
            });

            // Lỗi trước khi có chữ nào: backend trả JSON với mã 4xx/5xx.
            if (!response.ok || !response.body) {
                const body = await response.json().catch(() => null);
                throw new Error(body?.message ?? DEFAULT_ERROR);
            }

            lastPayloadRef.current = payloadKey;

            await readEventStream(response, ({ event, data }) => {
                if (event === "error") {
                    throw new Error(data.message ?? DEFAULT_ERROR);
                }
                if (data.text) {
                    gotText = true;
                    setReading((prev) => (prev ?? "") + data.text);
                }
            });
        } catch (err) {
            if (controller.signal.aborted) return;

            const message = err instanceof Error ? err.message : DEFAULT_ERROR;
            console.error("Không thể tạo kết quả tử vi:", err);
            setError(message);
            // Chưa có chữ nào: quay về form để hiện lỗi và cho gửi lại.
            if (!gotText) {
                lastPayloadRef.current = "";
                setReading(null);
            }
        } finally {
            if (abortRef.current === controller) {
                abortRef.current = null;
                submittingRef.current = false;
                setIsSubmitting(false);
            }
        }
    }

    if (reading !== null) {
        return (
            <DetailForecast
                reading={reading}
                isStreaming={isSubmitting}
                error={error}
                onBack={() => {
                    abortRef.current?.abort();
                    abortRef.current = null;
                    submittingRef.current = false;
                    setIsSubmitting(false);
                    setReading(null);
                    setError(null);
                    lastPayloadRef.current = "";
                }}
            />
        );
    }

    return (
        <section className={styles.section}>
            <div className={styles.card}>
                <div className={styles.sectionHeader}>
                    <div className={styles.sectionIcon}>
                        <svg
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="currentColor"
                        >
                            <path d="M12 0C12 6.627 6.627 12 0 12C6.627 12 12 17.373 12 24C12 17.373 17.373 12 24 12C17.373 12 12 6.627 12 0Z" />
                        </svg>
                    </div>

                    <h2 className={styles.sectionTitle}>
                        Khám phá bản mệnh
                    </h2>

                    <p className={styles.sectionSubtitle}>
                        Nhập thông tin để xem bản đồ sao của bạn
                    </p>
                </div>

                <form className={styles.fields} onSubmit={handleSubmit}>
                    <Input
                        name="name"
                        label="Tên"
                        placeholder="Nhập tên của bạn"
                        type={InputType.Text}
                        required
                    />

                    <Input
                        name="birthDate"
                        label="Ngày sinh"
                        type={InputType.Date}
                        required
                    />

                    <Input
                        name="birthTime"
                        label="Giờ sinh"
                        type={InputType.Time}
                        required
                    />

                    <Input
                        name="birthPlace"
                        label="Nơi sinh"
                        placeholder="Nhập nơi sinh"
                        type={InputType.Text}
                        required
                    />

                    <button
                        type="submit"
                        className={styles.submitBtn}
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? "Đang xem sao..." : "Xem kết quả"}
                    </button>

                    {error && (
                        <p className={styles.error} role="alert">
                            {error}
                        </p>
                    )}
                </form>
            </div>
        </section>
    );
};
