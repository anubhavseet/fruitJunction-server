import {
  Controller,
  Post,
  Req,
  Headers,
  HttpCode,
  BadRequestException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import * as crypto from 'crypto';
import { PaymentsService } from '../payments/payments.service';
import { WebhooksService } from './webhooks.service';

@Controller('api/payments')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly webhooksService: WebhooksService,
  ) {}

  @Post('webhook')
  @HttpCode(200)
  async handleRazorpayWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature?: string,
    @Headers('x-razorpay-event-id') eventIdHeader?: string,
  ) {
    if (!this.paymentsService.isWebhookConfigured()) {
      this.logger.error(
        'Received webhook request but RAZORPAY_WEBHOOK_SECRET is not configured',
      );
      throw new ServiceUnavailableException('Webhook verification not configured');
    }

    const rawBody = req.rawBody;
    if (!rawBody || !signature) {
      throw new BadRequestException('Missing raw body or x-razorpay-signature header');
    }

    const isValid = this.paymentsService.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      this.logger.warn('Rejected Razorpay webhook with invalid signature');
      throw new BadRequestException('Invalid webhook signature');
    }

    const payload =
      req.body && Object.keys(req.body).length > 0
        ? req.body
        : JSON.parse(rawBody.toString('utf8'));

    // Derive deterministic fallback event ID if header is ever absent
    const eventId =
      eventIdHeader?.trim() ||
      crypto.createHash('sha256').update(rawBody).digest('hex');

    return this.webhooksService.processRazorpayEvent({ eventId, payload });
  }
}
