import {
  Controller,
  Get,
  Post,
  Query,
  Req,
  Headers,
  HttpCode,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { WhatsAppService } from './whatsapp.service';

@Controller('api/whatsapp')
export class WhatsAppController {
  private readonly logger = new Logger(WhatsAppController.name);

  constructor(private readonly whatsappService: WhatsAppService) {}

  @Get('webhook')
  verifyWebhook(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') challenge?: string,
  ): string {
    const verified = this.whatsappService.verifyWebhookHandshake(
      mode,
      token,
      challenge,
    );
    if (!verified) {
      throw new ForbiddenException('Invalid WhatsApp webhook verification token');
    }
    this.logger.log('Meta WhatsApp webhook handshake verified');
    return verified;
  }

  @Post('webhook')
  @HttpCode(200)
  async handleIncomingWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature?: string,
  ) {
    if (this.whatsappService.hasAppSecret()) {
      const valid = this.whatsappService.verifyMetaSignature(
        req.rawBody || '',
        signature,
      );
      if (!valid) {
        this.logger.warn('Rejected WhatsApp webhook with invalid X-Hub-Signature-256');
        throw new BadRequestException('Invalid webhook signature');
      }
    } else if (this.whatsappService.isLiveConfigured()) {
      this.logger.warn(
        'WHATSAPP_APP_SECRET is missing while WhatsApp is enabled; rejecting unsigned request',
      );
      throw new BadRequestException('Webhook app secret not configured');
    }

    const payload =
      req.body && Object.keys(req.body).length > 0
        ? req.body
        : req.rawBody
          ? JSON.parse(req.rawBody.toString('utf8'))
          : {};

    return this.whatsappService.processWebhookPayload(payload);
  }
}
