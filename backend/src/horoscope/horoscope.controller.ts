import {
  Body,
  Controller,
  HttpException,
  InternalServerErrorException,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CreateHoroscopeDto } from './dto/create-horoscope.dto';
import { HoroscopeService } from './horoscope.service';

const toHttpException = (error: unknown): HttpException =>
  error instanceof HttpException
    ? error
    : new InternalServerErrorException('Không thể tạo kết quả tử vi lúc này');

@Controller('horoscope')
export class HoroscopeController {
  constructor(private readonly horoscopeService: HoroscopeService) {}

  @Post()
  createReading(@Body() data: CreateHoroscopeDto) {
    return this.horoscopeService.createReading(data);
  }

  /**
   * Server-Sent Events:
   *   data: {"text":"..."}            một đoạn chữ mới
   *   event: done / data: {}          viết xong
   *   event: error / data: {"message"} lỗi giữa chừng
   * Nếu lỗi trước khi có chữ đầu tiên thì trả về JSON lỗi với mã HTTP
   * bình thường (503/500), giống endpoint không stream.
   */
  @Post('stream')
  async streamReading(@Body() data: CreateHoroscopeDto, @Res() res: Response) {
    const clientAbort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) clientAbort.abort();
    });

    const stream = this.horoscopeService.streamReading(
      data,
      clientAbort.signal,
    );

    // Chờ đoạn chữ đầu tiên trước khi gửi header, để lỗi sớm còn trả được mã HTTP.
    let first: IteratorResult<string>;
    try {
      first = await stream.next();
    } catch (error) {
      const httpError = toHttpException(error);
      res.status(httpError.getStatus()).json(httpError.getResponse());
      return;
    }
    if (clientAbort.signal.aborted) return;

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const send = (event: string | null, payload: object) => {
      if (event) res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      if (!first.done) send(null, { text: first.value });
      for await (const text of stream) {
        send(null, { text });
      }
      send('done', {});
    } catch (error) {
      if (!clientAbort.signal.aborted) {
        send('error', { message: toHttpException(error).message });
      }
    } finally {
      res.end();
    }
  }
}
