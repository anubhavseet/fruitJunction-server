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

import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { SubscriptionsService } from './subscriptions.service';
import { SubscriptionPlan } from './entities/subscription-plan.entity';
import {
  Subscription,
  SubscriptionStatus,
  DeliveryTimeSlot,
} from './entities/subscription.entity';
import {
  SubscriptionDelivery,
  DeliveryStatus,
} from './entities/subscription-delivery.entity';
import { PaymentsService } from '../payments/payments.service';
import { PaymentStatus } from '../orders/entities/order.entity';

describe('SubscriptionsService + PaymentsService integration', () => {
  const plan: SubscriptionPlan = {
    id: 'plan-1',
    slug: 'trial-7-day',
    name: '7-Day Fresh Trial',
    description: 'Trial box',
    price: 799,
    periodLabel: '7 days',
    durationDays: 7,
    deliveryDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    features: [],
    popular: false,
    isActive: true,
    sortOrder: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  let subs: Subscription[];
  let deliveries: SubscriptionDelivery[];
  let planRepo: jest.Mocked<Repository<SubscriptionPlan>>;
  let subRepo: jest.Mocked<Repository<Subscription>>;
  let deliveryRepo: jest.Mocked<Repository<SubscriptionDelivery>>;
  let paymentsService: jest.Mocked<PaymentsService>;
  let service: SubscriptionsService;

  beforeEach(() => {
    subs = [];
    deliveries = [];

    planRepo = {
      count: jest.fn().mockResolvedValue(4),
      findOne: jest.fn(async ({ where }: any) => (where.id === plan.id ? plan : null)),
      find: jest.fn().mockResolvedValue([plan]),
    } as unknown as jest.Mocked<Repository<SubscriptionPlan>>;

    subRepo = {
      create: jest.fn((data: Partial<Subscription>) => ({
        id: 'sub-1',
        plan,
        deliveries: [],
        ...data,
      })),
      save: jest.fn(async (entity: Subscription) => {
        const idx = subs.findIndex((s) => s.id === entity.id);
        if (idx >= 0) {
          subs[idx] = { ...subs[idx], ...entity };
          return subs[idx];
        }
        subs.push(entity);
        return entity;
      }),
      findOne: jest.fn(async ({ where }: any) => {
        const found = subs.find((s) => s.id === where.id);
        if (!found) return null;
        return {
          ...found,
          plan,
          deliveries: deliveries.filter((d) => d.subscriptionId === found.id),
        };
      }),
      delete: jest.fn(async (id: string) => {
        subs = subs.filter((s) => s.id !== id);
        return {} as any;
      }),
    } as unknown as jest.Mocked<Repository<Subscription>>;

    deliveryRepo = {
      create: jest.fn((data: Partial<SubscriptionDelivery>) => ({
        id: `del-${deliveries.length + Math.random()}`,
        ...data,
      })),
      save: jest.fn(async (items: SubscriptionDelivery | SubscriptionDelivery[]) => {
        const arr = Array.isArray(items) ? items : [items];
        deliveries.push(...arr);
        return items as any;
      }),
    } as unknown as jest.Mocked<Repository<SubscriptionDelivery>>;

    paymentsService = {
      initiateSubscriptionPayment: jest.fn(),
      confirmSubscriptionPayment: jest.fn(),
    } as unknown as jest.Mocked<PaymentsService>;

    service = new SubscriptionsService(
      planRepo,
      subRepo,
      deliveryRepo,
      paymentsService,
    );
  });

  it('delegates checkout initiation to PaymentsService and cleans up on gateway error', async () => {
    paymentsService.initiateSubscriptionPayment.mockRejectedValueOnce(
      new BadRequestException('Razorpay auth failed'),
    );

    await expect(
      service.createSubscription('user-1', {
        planId: plan.id,
        startDate: '2026-12-25',
        timeSlot: DeliveryTimeSlot.SLOT_6_8_AM,
        deliveryAddress: 'Salt Lake, Kolkata',
        pincode: '700091',
      }),
    ).rejects.toThrow('Razorpay auth failed');

    expect(subRepo.delete).toHaveBeenCalledWith('sub-1');
    expect(subs).toHaveLength(0);
  });

  it('creates subscription, verifies via PaymentsService, activates and generates deliveries', async () => {
    paymentsService.initiateSubscriptionPayment.mockResolvedValueOnce({
      razorpayOrderId: 'order_rzp_sub_1',
      amount: 79900,
      currency: 'INR',
      keyId: 'rzp_test_123',
    });

    const created = await service.createSubscription('user-1', {
      planId: plan.id,
      startDate: '2026-12-25',
      timeSlot: DeliveryTimeSlot.SLOT_6_8_AM,
      deliveryAddress: 'Salt Lake, Kolkata',
      pincode: '700091',
    });

    expect(created.razorpayOrderId).toBe('order_rzp_sub_1');
    expect(created.subscription.status).toBe(SubscriptionStatus.PENDING_PAYMENT);
    expect(created.subscription.razorpayOrderId).toBe('order_rzp_sub_1');

    paymentsService.confirmSubscriptionPayment.mockResolvedValueOnce({
      status: PaymentStatus.PAID,
    } as any);

    const activated = await service.verifySubscriptionPayment('user-1', {
      subscriptionId: 'sub-1',
      razorpayOrderId: 'order_rzp_sub_1',
      razorpayPaymentId: 'pay_rzp_sub_1',
      razorpaySignature: 'valid_sig',
    });

    expect(paymentsService.confirmSubscriptionPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: 'sub-1',
        expectedRazorpayOrderId: 'order_rzp_sub_1',
        razorpayPaymentId: 'pay_rzp_sub_1',
      }),
    );
    expect(activated.status).toBe(SubscriptionStatus.ACTIVE);
    expect(activated.paymentStatus).toBe(PaymentStatus.PAID);
    expect(deliveries).toHaveLength(7);
    expect(deliveries.every((d) => d.status === DeliveryStatus.SCHEDULED)).toBe(true);
  });

  it('marks paymentStatus FAILED and generates zero deliveries on invalid signature', async () => {
    paymentsService.initiateSubscriptionPayment.mockResolvedValueOnce({
      razorpayOrderId: 'order_rzp_sub_bad',
      amount: 79900,
      currency: 'INR',
      keyId: 'rzp_test_123',
    });
    await service.createSubscription('user-1', {
      planId: plan.id,
      startDate: '2026-12-25',
      timeSlot: DeliveryTimeSlot.SLOT_6_8_AM,
      deliveryAddress: 'Salt Lake, Kolkata',
      pincode: '700091',
    });

    paymentsService.confirmSubscriptionPayment.mockRejectedValueOnce(
      new BadRequestException('Invalid payment signature'),
    );

    await expect(
      service.verifySubscriptionPayment('user-1', {
        subscriptionId: 'sub-1',
        razorpayOrderId: 'order_rzp_sub_bad',
        razorpayPaymentId: 'pay_bad',
        razorpaySignature: 'bad_sig',
      }),
    ).rejects.toThrow('Invalid payment signature');

    expect(subs[0].status).toBe(SubscriptionStatus.PENDING_PAYMENT);
    expect(subs[0].paymentStatus).toBe(PaymentStatus.FAILED);
    expect(deliveries).toHaveLength(0);
  });

  it('rolls a stale startDate forward when delayed payment activates subscription', async () => {
    subs.push({
      id: 'sub-stale',
      userId: 'u-1',
      planId: plan.id,
      plan,
      startDate: '2020-01-01',
      endDate: '2020-01-08',
      totalDeliveries: 7,
      completedDeliveries: 0,
      remainingDeliveries: 7,
      status: SubscriptionStatus.PENDING_PAYMENT,
      paymentStatus: PaymentStatus.PENDING,
      razorpayOrderId: 'order_stale',
      deliveries: [],
    } as unknown as Subscription);

    const minStart = service.getMinStartDateIso(plan.deliveryDays);
    const res = await service.activateSubscriptionFromVerifiedPayment({
      subscriptionId: 'sub-stale',
      razorpayOrderId: 'order_stale',
      razorpayPaymentId: 'pay_stale',
    });

    expect(res.cancelled).toBe(false);
    expect(res.alreadyActive).toBe(false);
    expect(res.subscription.status).toBe(SubscriptionStatus.ACTIVE);
    expect(res.subscription.startDate >= minStart).toBe(true);
    expect(deliveries).toHaveLength(7);
  });

  it('supports retrying payment and cancelling unpaid pending subscriptions', async () => {
    paymentsService.initiateSubscriptionPayment.mockResolvedValueOnce({
      razorpayOrderId: 'order_first',
      amount: 79900,
      currency: 'INR',
      keyId: 'rzp_test_123',
    });
    await service.createSubscription('user-1', {
      planId: plan.id,
      startDate: '2026-12-25',
      timeSlot: DeliveryTimeSlot.SLOT_6_8_AM,
      deliveryAddress: 'Salt Lake, Kolkata',
      pincode: '700091',
    });

    paymentsService.initiateSubscriptionPayment.mockResolvedValueOnce({
      razorpayOrderId: 'order_retry_2',
      amount: 79900,
      currency: 'INR',
      keyId: 'rzp_test_123',
    });
    const retry = await service.retrySubscriptionPayment('user-1', 'sub-1');
    expect(retry.razorpayOrderId).toBe('order_retry_2');
    expect(subs[0].razorpayOrderId).toBe('order_retry_2');
    expect(subs[0].paymentStatus).toBe(PaymentStatus.PENDING);

    const cancelled = await service.cancelSubscription('user-1', 'sub-1');
    expect(cancelled.status).toBe(SubscriptionStatus.CANCELLED);
  });
});
