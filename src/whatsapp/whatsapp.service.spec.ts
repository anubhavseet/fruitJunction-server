jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));
jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => {},
}));
jest.mock('typeorm', () => ({
  Repository: class Repository {},
  Entity: () => () => {},
  PrimaryGeneratedColumn: () => () => {},
  Column: () => () => {},
  CreateDateColumn: () => () => {},
  UpdateDateColumn: () => () => {},
  ManyToOne: () => () => {},
  OneToMany: () => () => {},
  JoinColumn: () => () => {},
  Index: () => () => {},
  Unique: () => () => {},
  BeforeInsert: () => () => {},
  BeforeUpdate: () => () => {},
}));

import * as crypto from 'crypto';
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { WhatsAppService, normalizeIndianPhone } from './whatsapp.service';
import {
  WhatsAppConversation,
  WhatsAppConversationStatus,
} from './entities/whatsapp-conversation.entity';
import {
  WhatsAppMessage,
  WhatsAppDeliveryStatus,
  WhatsAppMessageSource,
} from './entities/whatsapp-message.entity';
import { User } from '../users/entities/users.entity';
import {
  Order,
  OrderStatus,
  PaymentStatus,
} from '../orders/entities/order.entity';
import {
  Subscription,
  SubscriptionStatus,
} from '../subscriptions/entities/subscription.entity';
import { SubscriptionDelivery } from '../subscriptions/entities/subscription-delivery.entity';

function makeConfig(values: Record<string, string>): ConfigService {
  return {
    get: (k: string, d?: string) => values[k] ?? d,
  } as unknown as ConfigService;
}

describe('WhatsAppService', () => {
  let convs: WhatsAppConversation[];
  let msgs: WhatsAppMessage[];
  let users: User[];
  let orders: Order[];
  let subs: Subscription[];
  let deliveries: SubscriptionDelivery[];
  let service: WhatsAppService;

  const liveConfig = {
    WHATSAPP_ENABLED: 'true',
    WHATSAPP_PHONE_NUMBER_ID: '1234567890',
    WHATSAPP_ACCESS_TOKEN: 'EAAG_test_token_12345',
    WHATSAPP_VERIFY_TOKEN: 'verify_secret_abc',
    WHATSAPP_APP_SECRET: 'meta_app_secret_xyz',
    WHATSAPP_API_VERSION: 'v22.0',
  };

  beforeEach(() => {
    convs = [];
    msgs = [];
    users = [
      {
        userId: 'user-1',
        name: 'Adrija Sen',
        email: 'adrija@example.com',
        phoneNumber: 9876543210,
        whatsappOptIn: true,
      } as User,
    ];
    orders = [
      {
        id: 'order-1234-5678',
        userId: 'user-1',
        status: OrderStatus.PREPARING,
        paymentStatus: PaymentStatus.PAID,
        totalAmount: 450,
      } as Order,
    ];
    subs = [
      {
        id: 'sub-1',
        userId: 'user-1',
        status: SubscriptionStatus.ACTIVE,
        remainingDeliveries: 20,
        totalDeliveries: 26,
        endDate: '2027-01-20',
        timeSlot: 'SLOT_6_8_AM' as any,
        plan: {
          name: 'Solo Morning',
          deliveryDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
        } as any,
        deliveries: [],
      } as unknown as Subscription,
    ];
    deliveries = [];

    const makeRepo = <T extends Record<string, any>>(
      arr: T[],
      idKey = 'id',
    ) => ({
      findOne: jest.fn(
        async ({ where }: any) =>
          arr.find((x) =>
            Object.entries(where).every(([k, v]) => x[k] === v),
          ) ?? null,
      ),
      find: jest.fn(async ({ where }: any = {}) =>
        where
          ? arr.filter((x) =>
              Object.entries(where).every(([k, v]) => x[k] === v),
            )
          : [...arr],
      ),
      create: jest.fn((d: Partial<T>) => ({
        [idKey]: `${idKey}-${arr.length + Math.random()}`,
        ...d,
      })),
      save: jest.fn(async (e: T) => {
        const idx = arr.findIndex((x) => x[idKey] === e[idKey]);
        if (idx >= 0) {
          arr[idx] = { ...arr[idx], ...e };
          return arr[idx];
        }
        arr.push(e);
        return e;
      }),
    });

    service = new WhatsAppService(
      makeRepo(convs) as unknown as Repository<WhatsAppConversation>,
      makeRepo(msgs) as unknown as Repository<WhatsAppMessage>,
      makeRepo(users, 'userId') as unknown as Repository<User>,
      makeRepo(orders) as unknown as Repository<Order>,
      makeRepo(subs) as unknown as Repository<Subscription>,
      makeRepo(deliveries) as unknown as Repository<SubscriptionDelivery>,
      makeConfig(liveConfig),
    );

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ messages: [{ id: `wamid_${Math.random()}` }] }),
    }) as any;
  });

  it('normalizes Indian phone numbers to E.164 digits', () => {
    expect(normalizeIndianPhone('9876543210')).toBe('919876543210');
    expect(normalizeIndianPhone('+91 98765-43210')).toBe('919876543210');
    expect(normalizeIndianPhone(9876543210)).toBe('919876543210');
    expect(normalizeIndianPhone('123')).toBeNull();
  });

  it('verifies Meta webhook handshake and X-Hub-Signature-256', () => {
    expect(
      service.verifyWebhookHandshake('subscribe', 'verify_secret_abc', '12345'),
    ).toBe('12345');
    expect(
      service.verifyWebhookHandshake('subscribe', 'wrong', '12345'),
    ).toBeNull();

    const body = Buffer.from(
      JSON.stringify({ object: 'whatsapp_business_account' }),
    );
    const valid =
      'sha256=' +
      crypto
        .createHmac('sha256', 'meta_app_secret_xyz')
        .update(body)
        .digest('hex');
    expect(service.verifyMetaSignature(body, valid)).toBe(true);
    expect(service.verifyMetaSignature(body, 'sha256=bad')).toBe(false);
  });

  it('enforces the 24-hour reply window for free-form admin messages and pauses bot on reply', async () => {
    const conv = await service.findOrCreateConversation({
      phone: '9876543210',
    });
    expect(conv.userId).toBe('user-1');

    await expect(
      service.sendAdminTextMessage(conv.id, 'Hello'),
    ).rejects.toThrow(BadRequestException);

    convs[0].lastCustomerMessageAt = new Date();
    const sent = await service.sendAdminTextMessage(
      conv.id,
      'Your box is packed!',
    );
    expect(sent.source).toBe(WhatsAppMessageSource.ADMIN);
    expect(sent.deliveryStatus).toBe(WhatsAppDeliveryStatus.SENT);
    expect(convs[0].botPaused).toBe(true);
  });

  it('processes inbound messages, deduplicates wamid, triggers bot handoff, and tracks receipts', async () => {
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [
                  { wa_id: '919876543210', profile: { name: 'Adrija Sen' } },
                ],
                messages: [
                  {
                    id: 'wamid_in_1',
                    from: '919876543210',
                    type: 'text',
                    text: { body: 'Track Order' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    await service.processWebhookPayload(payload);
    expect(msgs.some((m) => m.waMessageId === 'wamid_in_1')).toBe(true);
    expect(
      msgs.some(
        (m) =>
          m.source === WhatsAppMessageSource.BOT && m.body.includes('ORDER-12'),
      ),
    ).toBe(true);

    // Duplicate delivery should not insert a second inbound row
    const countBefore = msgs.length;
    await service.processWebhookPayload(payload);
    expect(msgs.length).toBe(countBefore);

    // Talk to support pauses the bot
    await service.processWebhookPayload({
      entry: [
        {
          changes: [
            {
              value: {
                messages: [
                  {
                    id: 'wamid_in_2',
                    from: '919876543210',
                    type: 'interactive',
                    interactive: {
                      button_reply: {
                        id: 'btn_support',
                        title: 'Talk to Support',
                      },
                    },
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    expect(convs[0].botPaused).toBe(true);
    expect(convs[0].status).toBe(WhatsAppConversationStatus.OPEN);

    // Status receipt updates outbound message to READ
    const outMsg = msgs.find(
      (m) => m.direction === 'OUTBOUND' && m.waMessageId,
    )!;
    await service.processWebhookPayload({
      entry: [
        {
          changes: [
            {
              value: {
                statuses: [{ id: outMsg.waMessageId, status: 'read' }],
              },
            },
          ],
        },
      ],
    });
    expect(outMsg.deliveryStatus).toBe(WhatsAppDeliveryStatus.READ);
  });

  it('safely blocks admin sends and skips notifications when WHATSAPP_ENABLED=false', async () => {
    const standby = new WhatsAppService(
      {
        find: jest.fn().mockResolvedValue([]),
        findOne: jest.fn().mockResolvedValue({
          id: 'c1',
          waId: '919876543210',
          lastCustomerMessageAt: new Date(),
        }),
      } as any,
      { create: jest.fn(), save: jest.fn() } as any,
      { findOne: jest.fn() } as any,
      {} as any,
      {} as any,
      {} as any,
      makeConfig({ WHATSAPP_ENABLED: 'false' }),
    );
    expect(standby.isLiveConfigured()).toBe(false);
    await expect(standby.sendAdminTextMessage('c1', 'hi')).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(() => standby.notifyOrderConfirmed(orders[0])).not.toThrow();
  });

  it('retries template sends across en and en_US when Meta returns #132001', async () => {
    const conv = await service.findOrCreateConversation({
      phone: '9334481776',
    });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          error: {
            message:
              '(#132001) Template name does not exist in the translation',
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ messages: [{ id: 'wamid_tpl_ok' }] }),
      }) as any;

    const sent = await service.sendTemplateMessage({
      conversationId: conv.id,
      templateName: 'fj_order_confirmed',
      variables: ['Anubhav', 'ORD-1', '199', 'PAID'],
    });

    expect(global.fetch).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(
      (global.fetch as jest.Mock).mock.calls[0][1].body,
    );
    const secondBody = JSON.parse(
      (global.fetch as jest.Mock).mock.calls[1][1].body,
    );
    expect(firstBody.template.language.code).toBe('en');
    expect(secondBody.template.language.code).toBe('en_US');
    expect(sent.deliveryStatus).toBe(WhatsAppDeliveryStatus.SENT);
    expect(sent.waMessageId).toBe('wamid_tpl_ok');
  });
});
