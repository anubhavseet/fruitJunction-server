import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as crypto from 'crypto';
import {
  WhatsAppConversation,
  WhatsAppConversationStatus,
} from './entities/whatsapp-conversation.entity';
import {
  WhatsAppMessage,
  WhatsAppMessageDirection,
  WhatsAppMessageSource,
  WhatsAppMessageType,
  WhatsAppDeliveryStatus,
} from './entities/whatsapp-message.entity';
import { User } from '../users/entities/users.entity';
import { Order, OrderStatus } from '../orders/entities/order.entity';
import {
  Subscription,
  SubscriptionStatus,
} from '../subscriptions/entities/subscription.entity';
import {
  SubscriptionDelivery,
  DeliveryStatus,
} from '../subscriptions/entities/subscription-delivery.entity';
import {
  WhatsAppStatusResponse,
  WhatsAppTemplateInfo,
  WhatsAppCustomerContext,
} from './dto/whatsapp.types';
import { SendWhatsAppTemplateInput } from './dto/send-whatsapp.input';

const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const CUTOFF_HOUR_IST = 20;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export const WHATSAPP_TEMPLATES: WhatsAppTemplateInfo[] = [
  {
    name: 'hello_world',
    label: 'Meta Test (hello_world)',
    description:
      'Meta built-in starter template (en_US) — use to verify delivery immediately',
    placeholders: [],
  },
  {
    name: 'fj_order_confirmed',
    label: 'Order Confirmed',
    description:
      'Sent when a COD order is placed or Razorpay payment is captured',
    placeholders: ['Customer Name', 'Order ID', 'Total (₹)', 'Payment Status'],
  },
  {
    name: 'fj_order_preparing',
    label: 'Order Preparing',
    description: 'Sent when kitchen starts preparing the order',
    placeholders: ['Customer Name', 'Order ID'],
  },
  {
    name: 'fj_order_out_for_delivery',
    label: 'Out for Delivery',
    description: 'Sent when order is dispatched to rider',
    placeholders: ['Customer Name', 'Order ID', 'Delivery Address'],
  },
  {
    name: 'fj_order_delivered',
    label: 'Order Delivered',
    description: 'Sent when order is marked delivered',
    placeholders: ['Customer Name', 'Order ID'],
  },
  {
    name: 'fj_order_cancelled',
    label: 'Order Cancelled / Refunded',
    description: 'Sent on cancellation or full refund',
    placeholders: ['Customer Name', 'Order ID', 'Reason / Refund Note'],
  },
  {
    name: 'fj_sub_activated',
    label: 'Subscription Activated',
    description: 'Sent when prepaid morning pass is activated',
    placeholders: ['Customer Name', 'Plan Name', 'Start Date', 'Time Slot'],
  },
  {
    name: 'fj_sub_day_skipped',
    label: 'Delivery Day Skipped',
    description: 'Sent when customer skips a day with auto rollover',
    placeholders: ['Customer Name', 'Skipped Date', 'New End Date'],
  },
  {
    name: 'fj_sub_paused',
    label: 'Subscription Paused',
    description: 'Sent when customer pauses their subscription',
    placeholders: ['Customer Name', 'Remaining Deliveries'],
  },
  {
    name: 'fj_sub_resumed',
    label: 'Subscription Resumed',
    description: 'Sent when paused subscription resumes',
    placeholders: ['Customer Name', 'Resume Date', 'New End Date'],
  },
  {
    name: 'fj_sub_drop_update',
    label: 'Morning Drop Update',
    description: 'Sent when daily subscription box goes out or is delivered',
    placeholders: ['Customer Name', 'Date', 'Status', 'Rider Name'],
  },
  {
    name: 'fj_support_followup',
    label: 'Support Follow-up',
    description:
      'General template to initiate a chat outside the 24-hour window',
    placeholders: ['Customer Name', 'Message'],
  },
];

export function normalizeIndianPhone(
  raw: string | number | null | undefined,
): string | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

function isPlaceholder(val: string | undefined): boolean {
  if (!val) return true;
  const lower = val.trim().toLowerCase();
  return (
    lower === '' ||
    lower.includes('your_whatsapp') ||
    lower.includes('your_meta') ||
    lower.includes('your_random') ||
    lower.includes('placeholder')
  );
}

@Injectable()
export class WhatsAppService {
  private readonly logger = new Logger(WhatsAppService.name);
  private readonly enabled: boolean;
  private readonly phoneNumberId: string;
  private readonly accessToken: string;
  private readonly verifyToken: string;
  private readonly appSecret: string;
  private readonly apiVersion: string;
  private readonly defaultTemplateLanguage: string;
  private readonly webhookUrl =
    'https://api.fruitjunction.in/api/whatsapp/webhook';

  constructor(
    @InjectRepository(WhatsAppConversation)
    private readonly convRepo: Repository<WhatsAppConversation>,
    @InjectRepository(WhatsAppMessage)
    private readonly msgRepo: Repository<WhatsAppMessage>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Order)
    private readonly orderRepo: Repository<Order>,
    @InjectRepository(Subscription)
    private readonly subRepo: Repository<Subscription>,
    @InjectRepository(SubscriptionDelivery)
    private readonly deliveryRepo: Repository<SubscriptionDelivery>,
    private readonly configService: ConfigService,
  ) {
    this.enabled =
      (
        this.configService.get<string>('WHATSAPP_ENABLED') ?? 'false'
      ).toLowerCase() === 'true';
    this.phoneNumberId = (
      this.configService.get<string>('WHATSAPP_PHONE_NUMBER_ID') ?? ''
    ).trim();
    this.accessToken = (
      this.configService.get<string>('WHATSAPP_ACCESS_TOKEN') ?? ''
    ).trim();
    this.verifyToken = (
      this.configService.get<string>('WHATSAPP_VERIFY_TOKEN') ?? ''
    ).trim();
    this.appSecret = (
      this.configService.get<string>('WHATSAPP_APP_SECRET') ?? ''
    ).trim();
    this.apiVersion = (
      this.configService.get<string>('WHATSAPP_API_VERSION') ?? 'v22.0'
    ).trim();
    this.defaultTemplateLanguage =
      (
        this.configService.get<string>('WHATSAPP_TEMPLATE_LANGUAGE') ?? 'en'
      ).trim() || 'en';

    if (this.isLiveConfigured()) {
      this.logger.log(`WhatsApp Cloud API enabled (${this.apiVersion})`);
    } else {
      this.logger.log(
        'WhatsApp Cloud API is disabled or missing credentials (safe standby mode)',
      );
    }
  }

  isLiveConfigured(): boolean {
    return (
      this.enabled &&
      !isPlaceholder(this.phoneNumberId) &&
      !isPlaceholder(this.accessToken)
    );
  }

  isWithin24HourWindow(
    conv: Pick<WhatsAppConversation, 'lastCustomerMessageAt'>,
  ): boolean {
    if (!conv.lastCustomerMessageAt) return false;
    return (
      Date.now() - new Date(conv.lastCustomerMessageAt).getTime() <=
      TWENTY_FOUR_HOURS_MS
    );
  }

  verifyWebhookHandshake(
    mode?: string,
    token?: string,
    challenge?: string,
  ): string | null {
    if (!this.verifyToken || isPlaceholder(this.verifyToken)) return null;
    if (mode === 'subscribe' && token === this.verifyToken && challenge) {
      return challenge;
    }
    return null;
  }

  verifyMetaSignature(
    rawBody: Buffer | string,
    signatureHeader?: string,
  ): boolean {
    if (!this.appSecret || isPlaceholder(this.appSecret)) {
      return false;
    }
    if (
      !rawBody ||
      !signatureHeader ||
      !signatureHeader.startsWith('sha256=')
    ) {
      return false;
    }
    const receivedHex = signatureHeader.slice('sha256='.length).trim();
    const expectedHex = crypto
      .createHmac('sha256', this.appSecret)
      .update(rawBody)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedHex, 'utf8');
    const receivedBuf = Buffer.from(receivedHex, 'utf8');
    if (expectedBuf.length !== receivedBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, receivedBuf);
  }

  hasAppSecret(): boolean {
    return Boolean(this.appSecret && !isPlaceholder(this.appSecret));
  }

  async getStatus(): Promise<WhatsAppStatusResponse> {
    const unreadRows = await this.convRepo.find({
      select: { id: true, unreadCount: true },
    });
    const unreadTotal = unreadRows.reduce(
      (sum, r) => sum + (r.unreadCount || 0),
      0,
    );

    return {
      enabled: this.enabled,
      configured: this.isLiveConfigured(),
      apiVersion: this.apiVersion,
      webhookUrl: this.webhookUrl,
      unreadTotal,
      templates: WHATSAPP_TEMPLATES,
    };
  }

  async findOrCreateConversation(params: {
    phone: string | number;
    customerName?: string | null;
    userId?: string | null;
  }): Promise<WhatsAppConversation> {
    const waId = normalizeIndianPhone(params.phone);
    if (!waId) {
      throw new BadRequestException('Invalid phone number for WhatsApp');
    }

    let conv = await this.convRepo.findOne({
      where: { waId },
      relations: { user: true },
    });

    let matchedUser: User | null = null;
    if (params.userId) {
      matchedUser = await this.userRepo.findOne({
        where: { userId: params.userId },
      });
    } else if (!conv?.userId) {
      const last10 = waId.slice(-10);
      if (last10.length === 10 && /^\d+$/.test(last10)) {
        matchedUser = await this.userRepo.findOne({
          where: { phoneNumber: Number(last10) },
        });
      }
    }

    if (!conv) {
      conv = this.convRepo.create({
        waId,
        userId: matchedUser?.userId ?? params.userId ?? null,
        customerName: params.customerName || matchedUser?.name || waId,
        unreadCount: 0,
        botPaused: false,
        status: WhatsAppConversationStatus.OPEN,
      });
      conv = await this.convRepo.save(conv);
      if (matchedUser) conv.user = matchedUser;
      return conv;
    }

    let dirty = false;
    if (!conv.userId && matchedUser) {
      conv.userId = matchedUser.userId;
      conv.user = matchedUser;
      dirty = true;
    }
    if (
      params.customerName &&
      (!conv.customerName || conv.customerName === conv.waId)
    ) {
      conv.customerName = params.customerName;
      dirty = true;
    }
    if (dirty) {
      await this.convRepo.save(conv);
    }
    return conv;
  }

  async getConversations(
    filter?: string,
    search?: string,
  ): Promise<WhatsAppConversation[]> {
    const all = await this.convRepo.find({
      relations: { user: true },
      order: { lastMessageAt: 'DESC', createdAt: 'DESC' },
    });

    return all.filter((c) => {
      if (filter === 'UNREAD' && c.unreadCount <= 0) return false;
      if (filter === 'OPEN' && c.status !== WhatsAppConversationStatus.OPEN)
        return false;
      if (
        filter === 'RESOLVED' &&
        c.status !== WhatsAppConversationStatus.RESOLVED
      )
        return false;
      const q = search?.trim().toLowerCase();
      if (!q) return true;
      return (
        c.customerName?.toLowerCase().includes(q) ||
        c.waId.toLowerCase().includes(q) ||
        c.user?.name?.toLowerCase().includes(q) ||
        c.user?.email?.toLowerCase().includes(q) ||
        c.lastMessageText?.toLowerCase().includes(q)
      );
    });
  }

  async getMessages(
    conversationId: string,
    limit = 100,
  ): Promise<WhatsAppMessage[]> {
    const safeLimit = Math.min(Math.max(limit || 100, 1), 300);
    const msgs = await this.msgRepo.find({
      where: { conversationId },
      order: { createdAt: 'DESC' },
      take: safeLimit,
    });
    return msgs.reverse();
  }

  async getCustomerContext(
    conversationId: string,
  ): Promise<WhatsAppCustomerContext> {
    const conv = await this.convRepo.findOne({
      where: { id: conversationId },
      relations: { user: true },
    });
    if (!conv) {
      throw new NotFoundException('Conversation not found');
    }

    const withinServiceWindow = this.isWithin24HourWindow(conv);
    if (!conv.userId) {
      return {
        user: null,
        withinServiceWindow,
        recentOrders: [],
        subscriptions: [],
      };
    }

    const recentOrders = await this.orderRepo.find({
      where: { userId: conv.userId },
      relations: { items: true },
      order: { createdAt: 'DESC' },
      take: 5,
    });
    const subscriptions = await this.subRepo.find({
      where: { userId: conv.userId },
      relations: { plan: true },
      order: { createdAt: 'DESC' },
      take: 5,
    });

    return {
      user: conv.user ?? null,
      withinServiceWindow,
      recentOrders,
      subscriptions,
    };
  }

  async markConversationRead(
    conversationId: string,
  ): Promise<WhatsAppConversation> {
    const conv = await this.convRepo.findOne({
      where: { id: conversationId },
      relations: { user: true },
    });
    if (!conv) throw new NotFoundException('Conversation not found');
    conv.unreadCount = 0;
    return this.convRepo.save(conv);
  }

  async setConversationBotPaused(
    conversationId: string,
    paused: boolean,
  ): Promise<WhatsAppConversation> {
    const conv = await this.convRepo.findOne({
      where: { id: conversationId },
      relations: { user: true },
    });
    if (!conv) throw new NotFoundException('Conversation not found');
    conv.botPaused = paused;
    return this.convRepo.save(conv);
  }

  async updateConversationStatus(
    conversationId: string,
    status: WhatsAppConversationStatus,
  ): Promise<WhatsAppConversation> {
    const conv = await this.convRepo.findOne({
      where: { id: conversationId },
      relations: { user: true },
    });
    if (!conv) throw new NotFoundException('Conversation not found');
    conv.status = status;
    if (status === WhatsAppConversationStatus.RESOLVED) {
      conv.unreadCount = 0;
    }
    return this.convRepo.save(conv);
  }

  private async postToMetaGraph(
    payload: Record<string, unknown>,
  ): Promise<string | null> {
    if (!this.isLiveConfigured()) {
      throw new ServiceUnavailableException(
        'WhatsApp Cloud API is not configured yet. Set WHATSAPP_ENABLED=true and Meta credentials in .env.',
      );
    }

    const url = `https://graph.facebook.com/${this.apiVersion}/${this.phoneNumberId}/messages`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        ...payload,
      }),
    });

    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        json?.error?.message || `Meta Graph API error (${res.status})`;
      throw new BadRequestException(msg);
    }

    return json?.messages?.[0]?.id ?? null;
  }

  async sendAdminTextMessage(
    conversationId: string,
    text: string,
    source: WhatsAppMessageSource = WhatsAppMessageSource.ADMIN,
  ): Promise<WhatsAppMessage> {
    const trimmed = text?.trim();
    if (!trimmed) throw new BadRequestException('Message text cannot be empty');

    const conv = await this.convRepo.findOne({ where: { id: conversationId } });
    if (!conv) throw new NotFoundException('Conversation not found');

    if (
      source === WhatsAppMessageSource.ADMIN &&
      !this.isWithin24HourWindow(conv)
    ) {
      throw new BadRequestException(
        'Outside Meta 24-hour customer service window. Please send an approved template instead.',
      );
    }

    let waMessageId: string | null = null;
    let deliveryStatus = WhatsAppDeliveryStatus.SENT;
    let errorMessage: string | null = null;

    try {
      waMessageId = await this.postToMetaGraph({
        to: conv.waId,
        type: 'text',
        text: { body: trimmed, preview_url: false },
      });
    } catch (err) {
      if (err instanceof ServiceUnavailableException) {
        throw err;
      }
      deliveryStatus = WhatsAppDeliveryStatus.FAILED;
      errorMessage = err?.message || 'Failed sending to WhatsApp';
    }

    const msg = this.msgRepo.create({
      conversationId: conv.id,
      waMessageId,
      direction: WhatsAppMessageDirection.OUTBOUND,
      source,
      type: WhatsAppMessageType.TEXT,
      body: trimmed,
      deliveryStatus,
      errorMessage,
    });
    const saved = await this.msgRepo.save(msg);

    conv.lastMessageText = trimmed;
    conv.lastMessageAt = new Date();
    if (source === WhatsAppMessageSource.ADMIN) {
      // Automatic handoff: pause bot when a human replies
      conv.botPaused = true;
      conv.unreadCount = 0;
    }
    await this.convRepo.save(conv);
    return saved;
  }

  private async sendInteractiveButtons(
    conv: WhatsAppConversation,
    bodyText: string,
    buttons: Array<{ id: string; title: string }>,
  ): Promise<void> {
    const waMessageId = await this.postToMetaGraph({
      to: conv.waId,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: bodyText },
        action: {
          buttons: buttons.slice(0, 3).map((b) => ({
            type: 'reply',
            reply: { id: b.id, title: b.title.slice(0, 20) },
          })),
        },
      },
    }).catch((err) => {
      this.logger.warn(`Interactive button send failed: ${err?.message}`);
      return null;
    });

    const msg = this.msgRepo.create({
      conversationId: conv.id,
      waMessageId,
      direction: WhatsAppMessageDirection.OUTBOUND,
      source: WhatsAppMessageSource.BOT,
      type: WhatsAppMessageType.INTERACTIVE,
      body: bodyText,
      metadata: { buttons },
      deliveryStatus: waMessageId
        ? WhatsAppDeliveryStatus.SENT
        : WhatsAppDeliveryStatus.FAILED,
    });
    await this.msgRepo.save(msg);

    conv.lastMessageText = bodyText;
    conv.lastMessageAt = new Date();
    await this.convRepo.save(conv);
  }

  async sendTemplateMessage(
    input: SendWhatsAppTemplateInput,
    source: WhatsAppMessageSource = WhatsAppMessageSource.ADMIN,
  ): Promise<WhatsAppMessage> {
    const conv = await this.convRepo.findOne({
      where: { id: input.conversationId },
    });
    if (!conv) throw new NotFoundException('Conversation not found');

    const vars = (input.variables || []).map((v) => String(v ?? ''));
    const components = vars.length
      ? [
          {
            type: 'body',
            parameters: vars.map((text) => ({ type: 'text', text })),
          },
        ]
      : undefined;

    const languageCandidates =
      input.templateName === 'hello_world'
        ? ['en_US', 'en']
        : Array.from(
            new Set([this.defaultTemplateLanguage, 'en', 'en_US', 'en_GB']),
          );

    let waMessageId: string | null = null;
    let deliveryStatus = WhatsAppDeliveryStatus.SENT;
    let errorMessage: string | null = null;
    let usedLanguage = languageCandidates[0];

    for (let i = 0; i < languageCandidates.length; i++) {
      const code = languageCandidates[i];
      usedLanguage = code;
      try {
        waMessageId = await this.postToMetaGraph({
          to: conv.waId,
          type: 'template',
          template: {
            name: input.templateName,
            language: { code },
            ...(components ? { components } : {}),
          },
        });
        errorMessage = null;
        break;
      } catch (err) {
        if (
          err instanceof ServiceUnavailableException &&
          source === WhatsAppMessageSource.ADMIN
        ) {
          throw err;
        }
        const msgText = String(err?.message || 'Template send failed');
        const isTranslationMissing =
          msgText.includes('132001') ||
          msgText.toLowerCase().includes('does not exist in the translation');
        if (isTranslationMissing && i < languageCandidates.length - 1) {
          this.logger.warn(
            `Template "${input.templateName}" not found for language "${code}", retrying next English locale...`,
          );
          continue;
        }
        deliveryStatus = WhatsAppDeliveryStatus.FAILED;
        errorMessage = msgText;
        break;
      }
    }

    const summary = `[Template: ${input.templateName}]${vars.length ? ' ' + vars.join(' · ') : ''}`;
    const msg = this.msgRepo.create({
      conversationId: conv.id,
      waMessageId,
      direction: WhatsAppMessageDirection.OUTBOUND,
      source,
      type: WhatsAppMessageType.TEMPLATE,
      body: summary,
      templateName: input.templateName,
      metadata: { variables: vars, languageCode: usedLanguage },
      deliveryStatus,
      errorMessage,
      linkedOrderId: input.linkedOrderId ?? null,
      linkedSubscriptionId: input.linkedSubscriptionId ?? null,
    });
    const saved = await this.msgRepo.save(msg);

    conv.lastMessageText = summary;
    conv.lastMessageAt = new Date();
    if (source === WhatsAppMessageSource.ADMIN) {
      conv.botPaused = true;
      conv.unreadCount = 0;
    }
    await this.convRepo.save(conv);
    return saved;
  }

  // ---- Webhook inbound processing & rule-based self-service bot ----

  async processWebhookPayload(
    payload: Record<string, any>,
  ): Promise<{ received: boolean }> {
    const entries = Array.isArray(payload?.entry) ? payload.entry : [];

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value;
        if (!value) continue;

        // 1. Delivery receipts (sent / delivered / read / failed)
        const statuses = Array.isArray(value.statuses) ? value.statuses : [];
        for (const st of statuses) {
          await this.handleStatusReceipt(st);
        }

        // 2. Inbound customer messages
        const contacts = Array.isArray(value.contacts) ? value.contacts : [];
        const contactNameByWa = new Map<string, string>();
        for (const c of contacts) {
          if (c?.wa_id && c?.profile?.name) {
            contactNameByWa.set(String(c.wa_id), String(c.profile.name));
          }
        }

        const messages = Array.isArray(value.messages) ? value.messages : [];
        for (const incoming of messages) {
          await this.handleInboundMessage(
            incoming,
            contactNameByWa.get(String(incoming?.from)),
          );
        }
      }
    }

    return { received: true };
  }

  private async handleStatusReceipt(st: Record<string, any>): Promise<void> {
    const wamid = st?.id ? String(st.id) : null;
    if (!wamid) return;

    const existing = await this.msgRepo.findOne({
      where: { waMessageId: wamid },
    });
    if (!existing) return;

    const statusMap: Record<string, WhatsAppDeliveryStatus> = {
      sent: WhatsAppDeliveryStatus.SENT,
      delivered: WhatsAppDeliveryStatus.DELIVERED,
      read: WhatsAppDeliveryStatus.READ,
      failed: WhatsAppDeliveryStatus.FAILED,
    };
    const next = statusMap[String(st?.status || '').toLowerCase()];
    if (!next) return;

    existing.deliveryStatus = next;
    if (
      next === WhatsAppDeliveryStatus.FAILED &&
      Array.isArray(st?.errors) &&
      st.errors[0]
    ) {
      existing.errorMessage = String(
        st.errors[0].title || st.errors[0].message || 'Delivery failed',
      );
    }
    await this.msgRepo.save(existing);
  }

  private async handleInboundMessage(
    incoming: Record<string, any>,
    profileName?: string,
  ): Promise<void> {
    const waMessageId = incoming?.id ? String(incoming.id) : null;
    const fromPhone = incoming?.from ? String(incoming.from) : null;
    if (!fromPhone) return;

    // Deduplicate by Meta wamid
    if (waMessageId) {
      const dup = await this.msgRepo.findOne({ where: { waMessageId } });
      if (dup) return;
    }

    const conv = await this.findOrCreateConversation({
      phone: fromPhone,
      customerName: profileName || null,
    });

    let body = '';
    let actionId = '';
    let msgType = WhatsAppMessageType.TEXT;

    if (incoming.type === 'text') {
      body = String(incoming.text?.body || '');
    } else if (
      incoming.type === 'interactive' &&
      incoming.interactive?.button_reply
    ) {
      msgType = WhatsAppMessageType.INTERACTIVE;
      actionId = String(incoming.interactive.button_reply.id || '');
      body = String(incoming.interactive.button_reply.title || actionId);
    } else if (incoming.type === 'button') {
      msgType = WhatsAppMessageType.INTERACTIVE;
      actionId = String(incoming.button?.payload || '');
      body = String(incoming.button?.text || actionId);
    } else if (incoming.type === 'image') {
      msgType = WhatsAppMessageType.IMAGE;
      body = String(incoming.image?.caption || '[Image]');
    } else {
      body = `[${String(incoming.type || 'message')}]`;
    }

    const msg = this.msgRepo.create({
      conversationId: conv.id,
      waMessageId,
      direction: WhatsAppMessageDirection.INBOUND,
      source: WhatsAppMessageSource.CUSTOMER,
      type: msgType,
      body,
      metadata: actionId ? { actionId } : null,
      deliveryStatus: WhatsAppDeliveryStatus.DELIVERED,
    });
    await this.msgRepo.save(msg);

    const now = new Date();
    conv.lastMessageText = body;
    conv.lastMessageAt = now;
    conv.lastCustomerMessageAt = now;
    conv.unreadCount = (conv.unreadCount || 0) + 1;
    conv.status = WhatsAppConversationStatus.OPEN;
    await this.convRepo.save(conv);

    if (!conv.botPaused && this.isLiveConfigured()) {
      await this.runSelfServiceBot(conv, actionId || body.trim().toLowerCase());
    }
  }

  private getIstNowParts(): { dateStr: string; hour: number } {
    const now = new Date();
    const dateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const hourStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      hour12: false,
    }).format(now);
    return { dateStr, hour: parseInt(hourStr, 10) };
  }

  private addDaysIso(dateStr: string, days: number): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    return dt.toISOString().slice(0, 10);
  }

  private isAllowedDay(dateStr: string, allowedDays: string[]): boolean {
    const [y, m, d] = dateStr.split('-').map(Number);
    const code = DAY_CODES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return allowedDays.includes(code);
  }

  async runSelfServiceBot(
    conv: WhatsAppConversation,
    rawCommand: string,
  ): Promise<void> {
    const cmd = rawCommand.trim().toLowerCase();

    if (
      cmd === 'btn_support' ||
      cmd.includes('support') ||
      cmd.includes('help me') ||
      cmd.includes('agent')
    ) {
      conv.botPaused = true;
      await this.convRepo.save(conv);
      await this.sendAdminTextMessage(
        conv.id,
        'Thanks for reaching out! Our Fruit Junction team has been notified and will reply here shortly.',
        WhatsAppMessageSource.BOT,
      );
      return;
    }

    if (
      cmd === 'btn_track_order' ||
      cmd === 'track order' ||
      cmd === 'track' ||
      cmd === 'order'
    ) {
      if (!conv.userId) {
        await this.sendInteractiveButtons(
          conv,
          'I could not find a Fruit Junction account linked to this WhatsApp number yet. Tap below to chat with our team!',
          [{ id: 'btn_support', title: 'Talk to Support' }],
        );
        return;
      }
      const order = await this.orderRepo.findOne({
        where: { userId: conv.userId },
        relations: { items: true },
        order: { createdAt: 'DESC' },
      });
      if (!order) {
        await this.sendInteractiveButtons(
          conv,
          'You have no orders yet. Browse fresh fruit bowls & juices at https://www.fruitjunction.in/menu',
          [
            { id: 'btn_my_sub', title: 'My Subscription' },
            { id: 'btn_support', title: 'Talk to Support' },
          ],
        );
        return;
      }
      const text =
        `Latest Order #${order.id.slice(0, 8).toUpperCase()}\n` +
        `Status: ${order.status.replace(/_/g, ' ')}\n` +
        `Payment: ${order.paymentStatus}\n` +
        `Total: ₹${Number(order.totalAmount).toFixed(2)}`;
      await this.sendInteractiveButtons(conv, text, [
        { id: 'btn_my_sub', title: 'My Subscription' },
        { id: 'btn_support', title: 'Talk to Support' },
      ]);
      return;
    }

    if (
      cmd === 'btn_my_sub' ||
      cmd === 'my subscription' ||
      cmd === 'subscription' ||
      cmd === 'plan'
    ) {
      if (!conv.userId) {
        await this.sendInteractiveButtons(
          conv,
          'No Fruit Junction account is linked to this number yet. Explore plans at https://www.fruitjunction.in/plans',
          [{ id: 'btn_support', title: 'Talk to Support' }],
        );
        return;
      }
      const sub = await this.subRepo.findOne({
        where: { userId: conv.userId },
        relations: { plan: true },
        order: { createdAt: 'DESC' },
      });
      if (!sub) {
        await this.sendInteractiveButtons(
          conv,
          'You have no active morning subscription yet. View Mon–Sat plans at https://www.fruitjunction.in/plans',
          [{ id: 'btn_support', title: 'Talk to Support' }],
        );
        return;
      }
      const slot = sub.timeSlot === 'SLOT_8_9_AM' ? '8–9 AM' : '6–8 AM';
      const text =
        `Plan: ${sub.plan?.name || 'Fruit Junction Plan'}\n` +
        `Status: ${sub.status.replace(/_/g, ' ')}\n` +
        `Remaining: ${sub.remainingDeliveries} / ${sub.totalDeliveries} drops\n` +
        `Slot: ${slot} · Ends ${sub.endDate}`;
      await this.sendInteractiveButtons(
        conv,
        text,
        sub.status === SubscriptionStatus.ACTIVE
          ? [
              { id: 'btn_skip_tomorrow', title: 'Skip Tomorrow' },
              { id: 'btn_pause_sub', title: 'Pause Plan' },
              { id: 'btn_support', title: 'Talk to Support' },
            ]
          : [{ id: 'btn_support', title: 'Talk to Support' }],
      );
      return;
    }

    if (
      cmd === 'btn_skip_tomorrow' ||
      cmd === 'skip tomorrow' ||
      cmd === 'skip'
    ) {
      if (!conv.userId) {
        await this.sendAdminTextMessage(
          conv.id,
          'Please message us from your registered Fruit Junction phone number.',
          WhatsAppMessageSource.BOT,
        );
        return;
      }
      const sub = await this.subRepo.findOne({
        where: { userId: conv.userId, status: SubscriptionStatus.ACTIVE },
        relations: { plan: true, deliveries: true },
        order: { createdAt: 'DESC' },
      });
      if (!sub) {
        await this.sendAdminTextMessage(
          conv.id,
          'No active subscription found to skip tomorrow.',
          WhatsAppMessageSource.BOT,
        );
        return;
      }
      const { dateStr: todayIst, hour } = this.getIstNowParts();
      if (hour >= CUTOFF_HOUR_IST) {
        await this.sendAdminTextMessage(
          conv.id,
          'The 8:00 PM IST cutoff has passed for tomorrow’s drop. You can skip future dates in your dashboard: https://www.fruitjunction.in/dashboard?tab=subscriptions',
          WhatsAppMessageSource.BOT,
        );
        return;
      }
      const tomorrow = this.addDaysIso(todayIst, 1);
      const target = (sub.deliveries || []).find(
        (d) =>
          d.deliveryDate === tomorrow && d.status === DeliveryStatus.SCHEDULED,
      );
      if (!target) {
        await this.sendAdminTextMessage(
          conv.id,
          `No scheduled delivery found for tomorrow (${tomorrow}).`,
          WhatsAppMessageSource.BOT,
        );
        return;
      }

      target.status = DeliveryStatus.SKIPPED;
      await this.deliveryRepo.save(target);

      const allDates = sub.deliveries.map((d) => d.deliveryDate).sort();
      let nextDate = this.addDaysIso(
        allDates[allDates.length - 1] || tomorrow,
        1,
      );
      let safety = 0;
      while (
        !this.isAllowedDay(nextDate, sub.plan.deliveryDays) &&
        safety < 30
      ) {
        nextDate = this.addDaysIso(nextDate, 1);
        safety++;
      }
      await this.deliveryRepo.save(
        this.deliveryRepo.create({
          subscriptionId: sub.id,
          deliveryDate: nextDate,
          status: DeliveryStatus.SCHEDULED,
        }),
      );
      sub.endDate = nextDate;
      await this.subRepo.save(sub);

      await this.sendAdminTextMessage(
        conv.id,
        `Skipped tomorrow (${tomorrow}). Your delivery rolled over automatically — new end date: ${nextDate}.`,
        WhatsAppMessageSource.BOT,
      );
      return;
    }

    if (cmd === 'btn_pause_sub' || cmd === 'pause plan' || cmd === 'pause') {
      if (!conv.userId) return;
      const sub = await this.subRepo.findOne({
        where: { userId: conv.userId, status: SubscriptionStatus.ACTIVE },
        order: { createdAt: 'DESC' },
      });
      if (!sub) {
        await this.sendAdminTextMessage(
          conv.id,
          'You do not have an active subscription to pause.',
          WhatsAppMessageSource.BOT,
        );
        return;
      }
      sub.status = SubscriptionStatus.PAUSED;
      await this.subRepo.save(sub);
      await this.sendAdminTextMessage(
        conv.id,
        `Your ${sub.remainingDeliveries} remaining deliveries are paused safely. Resume anytime at https://www.fruitjunction.in/dashboard?tab=subscriptions`,
        WhatsAppMessageSource.BOT,
      );
      return;
    }

    // Default greeting / menu
    await this.sendInteractiveButtons(
      conv,
      'Hi from Fruit Junction! How can I help you today?',
      [
        { id: 'btn_track_order', title: 'Track Order' },
        { id: 'btn_my_sub', title: 'My Subscription' },
        { id: 'btn_support', title: 'Talk to Support' },
      ],
    );
  }

  // ---- Non-blocking automated notifications (safe no-op when disabled) ----

  private async safeNotifyUser(params: {
    userId: string;
    templateName: string;
    variables: string[];
    linkedOrderId?: string;
    linkedSubscriptionId?: string;
  }): Promise<void> {
    if (!this.isLiveConfigured()) return;
    try {
      const user = await this.userRepo.findOne({
        where: { userId: params.userId },
      });
      if (!user || !user.phoneNumber || user.whatsappOptIn === false) return;
      const conv = await this.findOrCreateConversation({
        phone: user.phoneNumber,
        customerName: user.name,
        userId: user.userId,
      });
      await this.sendTemplateMessage(
        {
          conversationId: conv.id,
          templateName: params.templateName,
          variables: params.variables,
          linkedOrderId: params.linkedOrderId,
          linkedSubscriptionId: params.linkedSubscriptionId,
        },
        WhatsAppMessageSource.NOTIFICATION,
      );
    } catch (err) {
      this.logger.warn(
        `WhatsApp notification ${params.templateName} failed safely: ${err?.message}`,
      );
    }
  }

  notifyOrderConfirmed(order: Order): void {
    void this.safeNotifyUser({
      userId: order.userId,
      templateName: 'fj_order_confirmed',
      variables: [
        order.user?.name || 'Customer',
        order.id.slice(0, 8).toUpperCase(),
        String(Number(order.totalAmount).toFixed(2)),
        order.paymentStatus,
      ],
      linkedOrderId: order.id,
    });
  }

  notifyOrderStatusChanged(order: Order): void {
    const map: Partial<Record<OrderStatus, { tpl: string; vars: string[] }>> = {
      [OrderStatus.PREPARING]: {
        tpl: 'fj_order_preparing',
        vars: [
          order.user?.name || 'Customer',
          order.id.slice(0, 8).toUpperCase(),
        ],
      },
      [OrderStatus.OUT_FOR_DELIVERY]: {
        tpl: 'fj_order_out_for_delivery',
        vars: [
          order.user?.name || 'Customer',
          order.id.slice(0, 8).toUpperCase(),
          order.deliveryAddress,
        ],
      },
      [OrderStatus.DELIVERED]: {
        tpl: 'fj_order_delivered',
        vars: [
          order.user?.name || 'Customer',
          order.id.slice(0, 8).toUpperCase(),
        ],
      },
      [OrderStatus.CANCELLED]: {
        tpl: 'fj_order_cancelled',
        vars: [
          order.user?.name || 'Customer',
          order.id.slice(0, 8).toUpperCase(),
          order.paymentStatus === 'REFUNDED'
            ? 'Full refund processed'
            : 'Order cancelled',
        ],
      },
    };
    const cfg = map[order.status];
    if (!cfg) return;
    void this.safeNotifyUser({
      userId: order.userId,
      templateName: cfg.tpl,
      variables: cfg.vars,
      linkedOrderId: order.id,
    });
  }

  notifySubscriptionActivated(sub: Subscription): void {
    const slot =
      sub.timeSlot === 'SLOT_8_9_AM' ? '8:00–9:00 AM' : '6:00–8:00 AM';
    void this.safeNotifyUser({
      userId: sub.userId,
      templateName: 'fj_sub_activated',
      variables: [
        sub.user?.name || 'Customer',
        sub.plan?.name || 'Morning Plan',
        sub.startDate,
        slot,
      ],
      linkedSubscriptionId: sub.id,
    });
  }

  notifySubscriptionDaySkipped(sub: Subscription, skippedDate: string): void {
    void this.safeNotifyUser({
      userId: sub.userId,
      templateName: 'fj_sub_day_skipped',
      variables: [sub.user?.name || 'Customer', skippedDate, sub.endDate],
      linkedSubscriptionId: sub.id,
    });
  }

  notifySubscriptionPaused(sub: Subscription): void {
    void this.safeNotifyUser({
      userId: sub.userId,
      templateName: 'fj_sub_paused',
      variables: [
        sub.user?.name || 'Customer',
        String(sub.remainingDeliveries),
      ],
      linkedSubscriptionId: sub.id,
    });
  }

  notifySubscriptionResumed(sub: Subscription, resumeDate: string): void {
    void this.safeNotifyUser({
      userId: sub.userId,
      templateName: 'fj_sub_resumed',
      variables: [sub.user?.name || 'Customer', resumeDate, sub.endDate],
      linkedSubscriptionId: sub.id,
    });
  }

  notifySubscriptionDropUpdate(delivery: SubscriptionDelivery): void {
    if (
      delivery.status !== DeliveryStatus.OUT_FOR_DELIVERY &&
      delivery.status !== DeliveryStatus.DELIVERED
    ) {
      return;
    }
    const sub = delivery.subscription;
    if (!sub?.userId) return;
    void this.safeNotifyUser({
      userId: sub.userId,
      templateName: 'fj_sub_drop_update',
      variables: [
        sub.user?.name || 'Customer',
        delivery.deliveryDate,
        delivery.status.replace(/_/g, ' '),
        delivery.assignedRider || 'Fruit Junction Rider',
      ],
      linkedSubscriptionId: sub.id,
    });
  }
}
