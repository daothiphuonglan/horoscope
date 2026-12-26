import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiError,
  GenerateContentConfig,
  GoogleGenAI,
  ThinkingLevel,
} from '@google/genai';
import { CreateHoroscopeDto } from './dto/create-horoscope.dto';

// Model chính trước, các model dự phòng sau.
// flash-lite lên đầu: đo thực tế chữ đầu tiên ~0,7s, cả bài ~3,5s,
// trong khi 3.8/3.7-flash hay bị quá tải (503) và chậm hơn nhiều.
// MINIMAL chỉ flash-lite hỗ trợ; các model còn lại dùng LOW.
const MODELS: { name: string; thinkingLevel: ThinkingLevel }[] = [
  { name: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
  { name: 'gemini-3.8-flash', thinkingLevel: ThinkingLevel.LOW },
  { name: 'gemini-3.7-flash', thinkingLevel: ThinkingLevel.LOW },
];
const RETRYABLE_STATUS = new Set([429, 500, 503]);
// Không stream: mỗi model chỉ được chờ tối đa chừng này cho cả bài.
const MODEL_TIMEOUT_MS = 30_000;
// Stream: mỗi model chỉ được chờ chừng này cho đến khi có chữ đầu tiên.
// Khi chữ đã bắt đầu chạy thì không cắt nữa.
const FIRST_CHUNK_TIMEOUT_MS = 5_000;

// Cùng thông tin sinh thì trả lại bài cũ ngay, không gọi Gemini nữa.
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;

const SYSTEM_INSTRUCTION = [
  'Bạn là trợ lý giải thích tử vi và chiêm tinh bằng tiếng Việt.',
  'Hãy viết dễ hiểu, tích cực và không khẳng định tương lai là chắc chắn.',
  'Không đưa ra chẩn đoán y tế, tư vấn pháp lý hoặc tài chính.',
].join(' ');

const isTimeout = (error: unknown) =>
  error instanceof Error &&
  (error.name === 'TimeoutError' || error.name === 'AbortError');

const isRetryable = (error: unknown) =>
  isTimeout(error) ||
  (error instanceof ApiError && RETRYABLE_STATUS.has(error.status));

const describeError = (error: unknown, timeoutMs: number) =>
  isTimeout(error)
    ? `timeout sau ${timeoutMs / 1000}s`
    : error instanceof ApiError
      ? `${error.status} ${error.message}`
      : error;

@Injectable()
export class HoroscopeService {
  private readonly ai: GoogleGenAI;
  private readonly cache = new Map<string, { text: string; expires: number }>();

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');

    if (!apiKey) {
      throw new Error('GEMINI_API_KEY chưa được cấu hình trong backend/.env');
    }

    this.ai = new GoogleGenAI({ apiKey });
  }

  async createReading(data: CreateHoroscopeDto) {
    const cached = this.getCached(data);
    if (cached) return { success: true, reading: cached };

    let lastError: unknown;

    // Thử lần lượt từng model; chỉ chuyển sang model sau khi model trước
    // lỗi tạm thời (500/503 quá tải, 429 hết quota, hoặc quá MODEL_TIMEOUT_MS).
    // Lỗi khác thì dừng ngay.
    for (const { name: model, thinkingLevel } of MODELS) {
      try {
        const response = await this.ai.models.generateContent({
          model,
          contents: this.buildPrompt(data),
          config: this.requestConfig(
            AbortSignal.timeout(MODEL_TIMEOUT_MS),
            thinkingLevel,
          ),
        });

        const reading = response.text?.trim();

        if (!reading) {
          throw new Error(`Gemini (${model}) không trả về nội dung`);
        }

        this.setCached(data, reading);
        return {
          success: true,
          reading,
        };
      } catch (error) {
        lastError = error;
        console.error(
          `Gemini API error [${model}]:`,
          describeError(error, MODEL_TIMEOUT_MS),
        );
        if (!isRetryable(error)) break;
      }
    }

    throw this.toHttpError(lastError);
  }

  /**
   * Trả về từng đoạn chữ ngay khi Gemini sinh ra.
   * Chỉ chuyển sang model dự phòng khi chưa gửi chữ nào cho client;
   * đã gửi rồi mà đứt giữa chừng thì báo lỗi, không ghép thêm bài khác.
   */
  async *streamReading(
    data: CreateHoroscopeDto,
    clientSignal: AbortSignal,
  ): AsyncGenerator<string> {
    const cached = this.getCached(data);
    if (cached) {
      yield cached;
      return;
    }

    let lastError: unknown;

    for (const { name: model, thinkingLevel } of MODELS) {
      const controller = new AbortController();
      const abortFromClient = () => controller.abort();
      clientSignal.addEventListener('abort', abortFromClient);

      let timedOut = false;
      const firstChunkTimer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, FIRST_CHUNK_TIMEOUT_MS);

      let started = false;

      try {
        const stream = await this.ai.models.generateContentStream({
          model,
          contents: this.buildPrompt(data),
          config: this.requestConfig(controller.signal, thinkingLevel),
        });

        let full = '';
        for await (const chunk of stream) {
          const text = chunk.text;
          if (!text) continue;

          if (!started) {
            started = true;
            clearTimeout(firstChunkTimer);
          }
          full += text;
          yield text;
        }

        if (!started) {
          throw new Error(`Gemini (${model}) không trả về nội dung`);
        }
        this.setCached(data, full.trim());
        return;
      } catch (error) {
        // Người dùng đã đóng trang / huỷ request: dừng im lặng.
        if (clientSignal.aborted) return;

        lastError = error;
        console.error(
          `Gemini stream error [${model}]:`,
          timedOut
            ? `không có chữ nào sau ${FIRST_CHUNK_TIMEOUT_MS / 1000}s`
            : describeError(error, FIRST_CHUNK_TIMEOUT_MS),
        );

        if (started) {
          throw new ServiceUnavailableException(
            'Kết nối tới AI bị gián đoạn, vui lòng thử lại',
          );
        }
        if (!timedOut && !isRetryable(error)) break;
      } finally {
        clearTimeout(firstChunkTimer);
        clientSignal.removeEventListener('abort', abortFromClient);
      }
    }

    throw this.toHttpError(lastError);
  }

  private requestConfig(
    abortSignal: AbortSignal,
    thinkingLevel: ThinkingLevel,
  ): GenerateContentConfig {
    return {
      abortSignal,
      // Bài tử vi không cần suy luận sâu; mức thinking thấp trả lời nhanh hơn.
      thinkingConfig: { thinkingLevel },
      systemInstruction: SYSTEM_INSTRUCTION,
    };
  }

  private cacheKey(data: CreateHoroscopeDto): string {
    return [data.name, data.birthDate, data.birthTime, data.birthPlace]
      .map((v) =>
        String(v ?? '')
          .trim()
          .toLowerCase(),
      )
      .join('|');
  }

  private getCached(data: CreateHoroscopeDto): string | null {
    const key = this.cacheKey(data);
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (entry.expires < Date.now()) {
      this.cache.delete(key);
      return null;
    }
    return entry.text;
  }

  private setCached(data: CreateHoroscopeDto, text: string) {
    if (!text) return;
    // Map giữ thứ tự thêm vào: đầy thì xoá mục cũ nhất.
    if (this.cache.size >= CACHE_MAX_ENTRIES) {
      const [oldest] = this.cache.keys();
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(this.cacheKey(data), {
      text,
      expires: Date.now() + CACHE_TTL_MS,
    });
  }

  // Log lỗi chi tiết ở server, nhưng không gửi lỗi nội bộ ra client.
  private toHttpError(lastError: unknown): HttpException {
    if (isRetryable(lastError)) {
      return new ServiceUnavailableException(
        'Hệ thống AI đang quá tải, vui lòng thử lại sau ít phút',
      );
    }
    return new InternalServerErrorException(
      'Không thể tạo kết quả tử vi lúc này',
    );
  }

  private buildPrompt(data: CreateHoroscopeDto): string {
    return `
Hãy tạo một bài đọc tử vi tổng quan từ thông tin sau:

- Họ tên: ${data.name}
- Ngày sinh: ${data.birthDate}
- Giờ sinh: ${data.birthTime}
- Nơi sinh: ${data.birthPlace}

Nội dung gồm:
1. Tổng quan tính cách
2. Điểm mạnh
3. Điểm cần cải thiện
4. Công việc
5. Tình cảm
6. Lời khuyên tổng quát

Viết bằng tiếng Việt, trình bày rõ ràng và dài khoảng 500 từ.
    `.trim();
  }
}
