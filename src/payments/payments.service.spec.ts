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
import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { PaymentsService } from './payments.service';
import { Payment, PaymentType } from './entities/payment.entity';
import { OrdersService } from '../orders/orders.service';
import { OrderStatus, PaymentStatus } from '../orders/entities/order.entity';

function createConfig(values: Record<string, string>): ConfigService {
  return {
    get: (key: string, fallback?: string) => values[key] ?? fallback,
  } as unknown as ConfigService;
}

function sign(orderId: string, paymentId: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

describe('PaymentsService', () => {
  const secret = 'test_secret_1234567890';
  const keyId = 'rzp_test_1234567890';

  let store: Payment[];
  let paymentRepo: jest.Mocked<Repository<Payment>>;
  let ordersService: jest.Mocked<OrdersService>;

  beforeEach(() => {
    store = [];
    paymentRepo = {
      create: jest.fn((data: Partial<Payment>) => ({
        id: `pay-row-${store.length + 1}`,
        ...data,
      })),
      save: jest.fn(async (entity: Payment) => {
        const idx = store.findIndex((p) => p.razorpayOrderId === entity.razorpayOrderId);
        if (idx >= 0) {
          store[idx] = { ...store[idx], ...entity };
          return store[idx];
        }
        store.push(entity);
        return entity;
      }),
      findOne: jest.fn(async ({ where }: any) =>
        store.find((p) => p.razorpayOrderId === where.razorpayOrderId) ?? null,
      ),
      find: jest.fn(async () => store),
    } as unknown as jest.Mocked<Repository<Payment>>;

    ordersService = {
      findById: jest.fn(),
      updatePaymentInfo: jest.fn(),
    } as unknown as jest.Mocked<OrdersService>;
  });

  it('detects real Razorpay keys and rejects placeholders', () => {
    const configured = new PaymentsService(
      paymentRepo,
      ordersService,
      createConfig({ RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: secret }),
    );
    expect(configured.isRazorpayConfigured()).toBe(true);

    const placeholder1 = new PaymentsService(
      paymentRepo,
      ordersService,
      createConfig({
        RAZORPAY_KEY_ID: 'your_razorpay_key_id',
        RAZORPAY_KEY_SECRET: 'some_secret',
      }),
    );
    expect(placeholder1.isRazorpayConfigured()).toBe(false);

    const placeholder2 = new PaymentsService(
      paymentRepo,
      ordersService,
      createConfig({
        RAZORPAY_KEY_ID: 'rzp_test_placeholder',
        RAZORPAY_KEY_SECRET: 'placeholder_secret',
      }),
    );
    expect(placeholder2.isRazorpayConfigured()).toBe(false);
  });

  it('creates and verifies subscription payments in the shared Payment table', async () => {
    const service = new PaymentsService(
      paymentRepo,
      ordersService,
      createConfig({ RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: secret }),
    );

    const mockCreate = jest.fn().mockResolvedValue({ id: 'order_sub_real_1' });
    (service as any).razorpay = { orders: { create: mockCreate } };

    const initRes = await service.initiateSubscriptionPayment({
      subscriptionId: 'sub-uuid-1111',
      userId: 'user-1',
      amount: 3000,
      planId: 'plan-1',
      planSlug: 'health-routine',
    });

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 300000,
        currency: 'INR',
        notes: expect.objectContaining({
          type: PaymentType.SUBSCRIPTION,
          subscriptionId: 'sub-uuid-1111',
          planSlug: 'health-routine',
        }),
      }),
    );
    expect(initRes.razorpayOrderId).toBe('order_sub_real_1');
    expect(initRes.amount).toBe(300000);
    expect(store).toHaveLength(1);
    expect(store[0].paymentType).toBe(PaymentType.SUBSCRIPTION);
    expect(store[0].orderId).toBeNull();
    expect(store[0].subscriptionId).toBe('sub-uuid-1111');
    expect(store[0].status).toBe(PaymentStatus.PENDING);

    const validSig = sign('order_sub_real_1', 'pay_real_1', secret);
    const verified = await service.confirmSubscriptionPayment({
      subscriptionId: 'sub-uuid-1111',
      expectedRazorpayOrderId: 'order_sub_real_1',
      userId: 'user-1',
      amount: 3000,
      razorpayOrderId: 'order_sub_real_1',
      razorpayPaymentId: 'pay_real_1',
      razorpaySignature: validSig,
    });

    expect(verified.status).toBe(PaymentStatus.PAID);
    expect(verified.razorpayPaymentId).toBe('pay_real_1');

    // Idempotent retry returns the same paid payment
    const again = await service.confirmSubscriptionPayment({
      subscriptionId: 'sub-uuid-1111',
      expectedRazorpayOrderId: 'order_sub_real_1',
      userId: 'user-1',
      amount: 3000,
      razorpayOrderId: 'order_sub_real_1',
      razorpayPaymentId: 'pay_real_1',
      razorpaySignature: validSig,
    });
    expect(again.status).toBe(PaymentStatus.PAID);
  });

  it('rejects forged simulated IDs and invalid signatures when Razorpay is configured', async () => {
    const service = new PaymentsService(
      paymentRepo,
      ordersService,
      createConfig({ RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: secret }),
    );
    (service as any).razorpay = { orders: { create: jest.fn() } };

    await expect(
      service.confirmSubscriptionPayment({
        subscriptionId: 'sub-uuid-2',
        expectedRazorpayOrderId: 'sub_sim_999',
        userId: 'user-1',
        amount: 799,
        razorpayOrderId: 'sub_sim_999',
        razorpayPaymentId: 'pay_sim_999',
        razorpaySignature: 'simulated_sig',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(store[0].status).toBe(PaymentStatus.FAILED);

    await expect(
      service.confirmSubscriptionPayment({
        subscriptionId: 'sub-uuid-2',
        expectedRazorpayOrderId: 'order_expected',
        userId: 'user-1',
        amount: 799,
        razorpayOrderId: 'order_different',
        razorpayPaymentId: 'pay_1',
        razorpaySignature: 'sig',
      }),
    ).rejects.toThrow('does not match');
  });

  it('verifies order payment and marks order confirmed', async () => {
    const service = new PaymentsService(
      paymentRepo,
      ordersService,
      createConfig({ RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: secret }),
    );
    (service as any).razorpay = {
      orders: { create: jest.fn().mockResolvedValue({ id: 'order_live_42' }) },
    };

    ordersService.findById.mockResolvedValue({
      id: 'ord-42',
      userId: 'user-1',
      totalAmount: 450,
      paymentStatus: PaymentStatus.PENDING,
      razorpayOrderId: 'order_live_42',
    } as any);

    const created = await service.createPaymentOrder('ord-42', 'user-1');
    expect(created.razorpayOrderId).toBe('order_live_42');
    expect(store[0].paymentType).toBe(PaymentType.ORDER);
    expect(store[0].orderId).toBe('ord-42');
    expect(store[0].subscriptionId).toBeNull();

    const sig = sign('order_live_42', 'pay_live_42', secret);
    const verified = await service.verifyPayment(
      {
        orderId: 'ord-42',
        razorpayOrderId: 'order_live_42',
        razorpayPaymentId: 'pay_live_42',
        razorpaySignature: sig,
      },
      'user-1',
    );

    expect(verified.success).toBe(true);
    expect(ordersService.updatePaymentInfo).toHaveBeenCalledWith(
      'ord-42',
      expect.objectContaining({
        paymentStatus: PaymentStatus.PAID,
        status: OrderStatus.CONFIRMED,
        razorpayPaymentId: 'pay_live_42',
        onlyAdvanceFromPending: true,
      }),
    );
  });

  it('verifies Razorpay webhook raw-body signatures strictly', () => {
    const whSecret = 'whsec_strong_test_secret';
    const service = new PaymentsService(
      paymentRepo,
      ordersService,
      createConfig({
        RAZORPAY_KEY_ID: keyId,
        RAZORPAY_KEY_SECRET: secret,
        RAZORPAY_WEBHOOK_SECRET: whSecret,
      }),
    );
    expect(service.isWebhookConfigured()).toBe(true);

    const rawBody = Buffer.from(JSON.stringify({ event: 'payment.captured' }), 'utf8');
    const validSig = crypto.createHmac('sha256', whSecret).update(rawBody).digest('hex');
    expect(service.verifyWebhookSignature(rawBody, validSig)).toBe(true);
    expect(service.verifyWebhookSignature(rawBody, 'bad_signature')).toBe(false);
    expect(service.verifyWebhookSignature(Buffer.from('tampered'), validSig)).toBe(false);

    const unconfigured = new PaymentsService(
      paymentRepo,
      ordersService,
      createConfig({ RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: secret }),
    );
    expect(unconfigured.isWebhookConfigured()).toBe(false);
    expect(unconfigured.verifyWebhookSignature(rawBody, validSig)).toBe(false);
  });

  it('uses simulation mode cleanly when Razorpay credentials are placeholders', async () => {
    const service = new PaymentsService(
      paymentRepo,
      ordersService,
      createConfig({
        RAZORPAY_KEY_ID: 'your_razorpay_key_id',
        RAZORPAY_KEY_SECRET: 'placeholder',
      }),
    );

    const init = await service.initiateSubscriptionPayment({
      subscriptionId: 'sub-sim-1',
      userId: 'user-1',
      amount: 799,
      planId: 'plan-trial',
      planSlug: 'trial-7-day',
    });
    expect(init.razorpayOrderId.startsWith('sub_sim_')).toBe(true);

    const confirmed = await service.confirmSubscriptionPayment({
      subscriptionId: 'sub-sim-1',
      expectedRazorpayOrderId: init.razorpayOrderId,
      userId: 'user-1',
      amount: 799,
      razorpayOrderId: init.razorpayOrderId,
      razorpayPaymentId: 'pay_sim_1',
      razorpaySignature: 'simulated_sig',
    });
    expect(confirmed.status).toBe(PaymentStatus.PAID);
  });
});
