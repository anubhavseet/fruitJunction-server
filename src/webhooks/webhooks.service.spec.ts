jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));
jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => {},
}));
jest.mock('typeorm', () => ({
  Repository: class Repository {},
  DataSource: class DataSource {},
  EntityManager: class EntityManager {},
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

import { DataSource, Repository } from 'typeorm';
import { WebhooksService } from './webhooks.service';
import { WebhookEvent, WebhookEventStatus } from './entities/webhook-event.entity';
import { Payment, PaymentType } from '../payments/entities/payment.entity';
import { Order, OrderStatus, PaymentStatus } from '../orders/entities/order.entity';
import {
  Subscription,
  SubscriptionStatus,
} from '../subscriptions/entities/subscription.entity';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';

describe('WebhooksService', () => {
  let events: WebhookEvent[];
  let payments: Payment[];
  let orders: Order[];
  let subs: Subscription[];
  let service: WebhooksService;
  let subscriptionsService: jest.Mocked<SubscriptionsService>;

  beforeEach(() => {
    events = [];
    payments = [];
    orders = [];
    subs = [];

    const webhookEventRepo = {
      create: jest.fn((d: Partial<WebhookEvent>) => ({ id: `ev-${events.length + 1}`, ...d })),
      save: jest.fn(async (e: WebhookEvent) => {
        const existing = events.findIndex((x) => x.eventId === e.eventId);
        if (existing >= 0 && events[existing].id !== e.id) {
          const dup: any = new Error('duplicate key');
          dup.code = '23505';
          throw dup;
        }
        if (existing >= 0) {
          events[existing] = { ...events[existing], ...e };
          return events[existing];
        }
        events.push(e);
        return e;
      }),
      find: jest.fn(async () => events),
    } as unknown as jest.Mocked<Repository<WebhookEvent>>;

    const makeRepo = <T extends Record<string, any>>(arr: T[], idKey: string) => ({
      findOne: jest.fn(async ({ where }: any) =>
        arr.find((item) =>
          Object.entries(where).every(([k, v]) => item[k] === v),
        ) ?? null,
      ),
      create: jest.fn((d: Partial<T>) => ({ [idKey]: `new-${arr.length + 1}`, ...d })),
      save: jest.fn(async (entity: T) => {
        const idx = arr.findIndex((item) => item[idKey] === entity[idKey]);
        if (idx >= 0) {
          arr[idx] = { ...arr[idx], ...entity };
          return arr[idx];
        }
        arr.push(entity);
        return entity;
      }),
    });

    const paymentRepo = makeRepo(payments, 'id');
    const orderRepo = makeRepo(orders, 'id');
    const subRepo = makeRepo(subs, 'id');

    const manager = {
      getRepository: jest.fn((entity: any) => {
        if (entity === Payment) return paymentRepo;
        if (entity === Order) return orderRepo;
        if (entity === Subscription) return subRepo;
        return null;
      }),
    };

    const dataSource = {
      transaction: jest.fn(async (cb: any) => cb(manager)),
    } as unknown as DataSource;

    subscriptionsService = {
      activateSubscriptionFromVerifiedPayment: jest.fn(async ({ subscriptionId, razorpayOrderId, razorpayPaymentId }: any) => {
        const s = subs.find((x) => x.id === subscriptionId)!;
        if (s.status === SubscriptionStatus.CANCELLED) {
          return { subscription: s, alreadyActive: false, cancelled: true };
        }
        s.status = SubscriptionStatus.ACTIVE;
        s.paymentStatus = PaymentStatus.PAID;
        s.razorpayOrderId = razorpayOrderId;
        s.razorpayPaymentId = razorpayPaymentId;
        return { subscription: s, alreadyActive: false, cancelled: false };
      }),
    } as unknown as jest.Mocked<SubscriptionsService>;

    service = new WebhooksService(webhookEventRepo, dataSource, subscriptionsService);
  });

  it('deduplicates repeated x-razorpay-event-id cleanly', async () => {
    orders.push({
      id: 'ord-1',
      userId: 'u-1',
      totalAmount: 500,
      status: OrderStatus.PENDING,
      paymentStatus: PaymentStatus.PENDING,
      razorpayOrderId: 'order_rzp_1',
    } as Order);

    payments.push({
      id: 'pay-row-1',
      paymentType: PaymentType.ORDER,
      orderId: 'ord-1',
      subscriptionId: null,
      userId: 'u-1',
      amount: 500,
      currency: 'INR',
      razorpayOrderId: 'order_rzp_1',
      status: PaymentStatus.PENDING,
      amountRefunded: 0,
      needsManualReview: false,
    } as Payment);

    const payload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_1',
            order_id: 'order_rzp_1',
            amount: 50000,
            currency: 'INR',
            method: 'upi',
          },
        },
      },
    };

    const first = await service.processRazorpayEvent({ eventId: 'evt_1', payload });
    expect(first.received).toBe(true);
    expect(first.duplicate).toBeFalsy();
    expect(payments[0].status).toBe(PaymentStatus.PAID);
    expect(payments[0].gatewayMethod).toBe('upi');
    expect(orders[0].status).toBe(OrderStatus.CONFIRMED);
    expect(orders[0].paymentId).toBe('pay_1');
    expect(events[0].status).toBe(WebhookEventStatus.PROCESSED);

    const second = await service.processRazorpayEvent({ eventId: 'evt_1', payload });
    expect(second.duplicate).toBe(true);
    expect(events).toHaveLength(1);
  });

  it('never regresses order status when webhook replays after delivery started', async () => {
    orders.push({
      id: 'ord-prog',
      userId: 'u-1',
      totalAmount: 300,
      status: OrderStatus.OUT_FOR_DELIVERY,
      paymentStatus: PaymentStatus.PENDING,
      razorpayOrderId: 'order_prog',
    } as Order);

    payments.push({
      id: 'p-prog',
      paymentType: PaymentType.ORDER,
      orderId: 'ord-prog',
      userId: 'u-1',
      amount: 300,
      currency: 'INR',
      razorpayOrderId: 'order_prog',
      status: PaymentStatus.PENDING,
      amountRefunded: 0,
      needsManualReview: false,
    } as Payment);

    await service.processRazorpayEvent({
      eventId: 'evt_prog',
      payload: {
        event: 'order.paid',
        payload: {
          order: { entity: { id: 'order_prog', amount_paid: 30000, currency: 'INR' } },
          payment: { entity: { id: 'pay_prog', order_id: 'order_prog', amount: 30000, currency: 'INR' } },
        },
      },
    });

    expect(orders[0].paymentStatus).toBe(PaymentStatus.PAID);
    expect(orders[0].status).toBe(OrderStatus.OUT_FOR_DELIVERY);
  });

  it('activates a pending subscription on payment.captured', async () => {
    subs.push({
      id: 'sub-1',
      userId: 'u-1',
      amountPaid: 3000,
      status: SubscriptionStatus.PENDING_PAYMENT,
      paymentStatus: PaymentStatus.PENDING,
      razorpayOrderId: 'order_sub_1',
    } as Subscription);

    payments.push({
      id: 'ps-1',
      paymentType: PaymentType.SUBSCRIPTION,
      orderId: null,
      subscriptionId: 'sub-1',
      userId: 'u-1',
      amount: 3000,
      currency: 'INR',
      razorpayOrderId: 'order_sub_1',
      status: PaymentStatus.PENDING,
      amountRefunded: 0,
      needsManualReview: false,
    } as Payment);

    await service.processRazorpayEvent({
      eventId: 'evt_sub_1',
      payload: {
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: 'pay_sub_1',
              order_id: 'order_sub_1',
              amount: 300000,
              currency: 'INR',
              method: 'upi',
            },
          },
        },
      },
    });

    expect(subscriptionsService.activateSubscriptionFromVerifiedPayment).toHaveBeenCalledTimes(1);
    expect(subs[0].status).toBe(SubscriptionStatus.ACTIVE);
    expect(payments[0].status).toBe(PaymentStatus.PAID);
  });

  it('flags amount mismatch for manual review without activating subscription', async () => {
    subs.push({
      id: 'sub-mis',
      userId: 'u-1',
      amountPaid: 3000,
      status: SubscriptionStatus.PENDING_PAYMENT,
      paymentStatus: PaymentStatus.PENDING,
      razorpayOrderId: 'order_mis',
    } as Subscription);

    payments.push({
      id: 'pm-1',
      paymentType: PaymentType.SUBSCRIPTION,
      subscriptionId: 'sub-mis',
      userId: 'u-1',
      amount: 3000,
      currency: 'INR',
      razorpayOrderId: 'order_mis',
      status: PaymentStatus.PENDING,
      amountRefunded: 0,
      needsManualReview: false,
    } as Payment);

    await service.processRazorpayEvent({
      eventId: 'evt_mis',
      payload: {
        event: 'payment.captured',
        payload: {
          payment: {
            entity: { id: 'pay_mis', order_id: 'order_mis', amount: 10000, currency: 'INR' },
          },
        },
      },
    });

    expect(subscriptionsService.activateSubscriptionFromVerifiedPayment).not.toHaveBeenCalled();
    expect(payments[0].needsManualReview).toBe(true);
    expect(payments[0].reviewNote).toContain('Amount mismatch');
  });

  it('flags duplicate retry payment for manual review on already-active subscription', async () => {
    subs.push({
      id: 'sub-dup',
      userId: 'u-1',
      amountPaid: 799,
      status: SubscriptionStatus.ACTIVE,
      paymentStatus: PaymentStatus.PAID,
      razorpayOrderId: 'order_new',
      razorpayPaymentId: 'pay_new',
    } as Subscription);

    payments.push({
      id: 'p-old',
      paymentType: PaymentType.SUBSCRIPTION,
      subscriptionId: 'sub-dup',
      userId: 'u-1',
      amount: 799,
      currency: 'INR',
      razorpayOrderId: 'order_old',
      status: PaymentStatus.PENDING,
      amountRefunded: 0,
      needsManualReview: false,
    } as Payment);

    await service.processRazorpayEvent({
      eventId: 'evt_dup_pay',
      payload: {
        event: 'payment.captured',
        payload: {
          payment: {
            entity: { id: 'pay_old', order_id: 'order_old', amount: 79900, currency: 'INR' },
          },
        },
      },
    });

    expect(payments[0].status).toBe(PaymentStatus.PAID);
    expect(payments[0].needsManualReview).toBe(true);
    expect(payments[0].reviewNote).toContain('Duplicate captured payment');
    expect(subscriptionsService.activateSubscriptionFromVerifiedPayment).not.toHaveBeenCalled();
  });

  it('flags payment captured on cancelled order for manual review without re-confirming', async () => {
    orders.push({
      id: 'ord-can',
      userId: 'u-1',
      totalAmount: 250,
      status: OrderStatus.CANCELLED,
      paymentStatus: PaymentStatus.PENDING,
      razorpayOrderId: 'order_can',
    } as Order);

    payments.push({
      id: 'pc-1',
      paymentType: PaymentType.ORDER,
      orderId: 'ord-can',
      userId: 'u-1',
      amount: 250,
      currency: 'INR',
      razorpayOrderId: 'order_can',
      status: PaymentStatus.PENDING,
      amountRefunded: 0,
      needsManualReview: false,
    } as Payment);

    await service.processRazorpayEvent({
      eventId: 'evt_can',
      payload: {
        event: 'payment.captured',
        payload: {
          payment: {
            entity: { id: 'pay_can', order_id: 'order_can', amount: 25000, currency: 'INR' },
          },
        },
      },
    });

    expect(orders[0].status).toBe(OrderStatus.CANCELLED);
    expect(payments[0].needsManualReview).toBe(true);
    expect(payments[0].reviewNote).toContain('cancelled order');
  });

  it('ignores stale payment.failed when payment is already PAID', async () => {
    orders.push({
      id: 'ord-paid',
      userId: 'u-1',
      totalAmount: 400,
      status: OrderStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      razorpayOrderId: 'order_paid',
    } as Order);

    payments.push({
      id: 'pp-1',
      paymentType: PaymentType.ORDER,
      orderId: 'ord-paid',
      userId: 'u-1',
      amount: 400,
      currency: 'INR',
      razorpayOrderId: 'order_paid',
      status: PaymentStatus.PAID,
      amountRefunded: 0,
      needsManualReview: false,
    } as Payment);

    await service.processRazorpayEvent({
      eventId: 'evt_fail_late',
      payload: {
        event: 'payment.failed',
        payload: {
          payment: {
            entity: {
              id: 'pay_fail_late',
              order_id: 'order_paid',
              error_code: 'BAD_REQUEST_ERROR',
              error_description: 'UPI timeout',
            },
          },
        },
      },
    });

    expect(payments[0].status).toBe(PaymentStatus.PAID);
    expect(orders[0].paymentStatus).toBe(PaymentStatus.PAID);
  });

  it('records payment.failed reason and marks pending subscription FAILED', async () => {
    subs.push({
      id: 'sub-f',
      userId: 'u-1',
      amountPaid: 799,
      status: SubscriptionStatus.PENDING_PAYMENT,
      paymentStatus: PaymentStatus.PENDING,
      razorpayOrderId: 'order_sf',
    } as Subscription);

    payments.push({
      id: 'psf-1',
      paymentType: PaymentType.SUBSCRIPTION,
      subscriptionId: 'sub-f',
      userId: 'u-1',
      amount: 799,
      currency: 'INR',
      razorpayOrderId: 'order_sf',
      status: PaymentStatus.PENDING,
      amountRefunded: 0,
      needsManualReview: false,
    } as Payment);

    await service.processRazorpayEvent({
      eventId: 'evt_sf',
      payload: {
        event: 'payment.failed',
        payload: {
          payment: {
            entity: {
              id: 'pay_sf',
              order_id: 'order_sf',
              method: 'upi',
              error_code: 'GATEWAY_ERROR',
              error_description: 'Bank declined',
            },
          },
        },
      },
    });

    expect(payments[0].status).toBe(PaymentStatus.FAILED);
    expect(payments[0].failureReason).toBe('Bank declined');
    expect(subs[0].paymentStatus).toBe(PaymentStatus.FAILED);
    expect(subs[0].status).toBe(SubscriptionStatus.PENDING_PAYMENT);
  });

  it('handles full and partial refund.processed plus refund.failed', async () => {
    orders.push({
      id: 'ord-ref',
      userId: 'u-1',
      totalAmount: 1000,
      status: OrderStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      razorpayOrderId: 'order_ref',
      razorpayPaymentId: 'pay_ref',
    } as Order);

    payments.push({
      id: 'pr-1',
      paymentType: PaymentType.ORDER,
      orderId: 'ord-ref',
      userId: 'u-1',
      amount: 1000,
      currency: 'INR',
      razorpayOrderId: 'order_ref',
      razorpayPaymentId: 'pay_ref',
      status: PaymentStatus.PAID,
      amountRefunded: 0,
      needsManualReview: false,
    } as Payment);

    await service.processRazorpayEvent({
      eventId: 'evt_ref_part',
      payload: {
        event: 'refund.processed',
        payload: {
          refund: { entity: { id: 'rfnd_1', payment_id: 'pay_ref', amount: 40000 } },
        },
      },
    });
    expect(payments[0].status).toBe(PaymentStatus.PAID);
    expect(payments[0].amountRefunded).toBe(400);

    await service.processRazorpayEvent({
      eventId: 'evt_ref_full',
      payload: {
        event: 'refund.processed',
        payload: {
          refund: { entity: { id: 'rfnd_2', payment_id: 'pay_ref', amount: 60000 } },
        },
      },
    });
    expect(payments[0].status).toBe(PaymentStatus.REFUNDED);
    expect(payments[0].amountRefunded).toBe(1000);
    expect(orders[0].paymentStatus).toBe(PaymentStatus.REFUNDED);
    expect(orders[0].status).toBe(OrderStatus.CANCELLED);

    await service.processRazorpayEvent({
      eventId: 'evt_ref_fail',
      payload: {
        event: 'refund.failed',
        payload: {
          refund: { entity: { id: 'rfnd_bad', payment_id: 'pay_ref', status: 'failed' } },
        },
      },
    });
    expect(payments[0].needsManualReview).toBe(true);
  });
});
