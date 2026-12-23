import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  WebhookEvent,
  WebhookEventStatus,
} from './entities/webhook-event.entity';
import { Payment, PaymentType } from '../payments/entities/payment.entity';
import { Order, OrderStatus, PaymentStatus } from '../orders/entities/order.entity';
import {
  Subscription,
  SubscriptionStatus,
} from '../subscriptions/entities/subscription.entity';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { WhatsAppService } from '../whatsapp/whatsapp.service';

export interface WebhookProcessResult {
  received: boolean;
  duplicate?: boolean;
  ignored?: boolean;
  eventId: string;
  eventType: string;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(
    @InjectRepository(WebhookEvent)
    private readonly webhookEventRepo: Repository<WebhookEvent>,
    private readonly dataSource: DataSource,
    private readonly subscriptionsService: SubscriptionsService,
    @Optional()
    private readonly whatsappService?: WhatsAppService,
  ) {}

  async getRecentEvents(limit = 50): Promise<WebhookEvent[]> {
    const safeLimit = Math.min(Math.max(limit || 50, 1), 200);
    return this.webhookEventRepo.find({
      order: { createdAt: 'DESC' },
      take: safeLimit,
    });
  }

  async processRazorpayEvent(params: {
    eventId: string;
    payload: Record<string, any>;
  }): Promise<WebhookProcessResult> {
    const eventType = String(params.payload?.event || 'unknown');
    const paymentEntity = params.payload?.payload?.payment?.entity;
    const orderEntity = params.payload?.payload?.order?.entity;
    const refundEntity = params.payload?.payload?.refund?.entity;

    const razorpayOrderId: string | null =
      paymentEntity?.order_id || orderEntity?.id || null;
    const razorpayPaymentId: string | null =
      paymentEntity?.id || refundEntity?.payment_id || null;

    // Step 1: Idempotency check via unique eventId insert
    let eventRecord: WebhookEvent;
    try {
      eventRecord = this.webhookEventRepo.create({
        eventId: params.eventId,
        eventType,
        razorpayOrderId,
        razorpayPaymentId,
        status: WebhookEventStatus.RECEIVED,
        payload: params.payload,
      });
      eventRecord = await this.webhookEventRepo.save(eventRecord);
    } catch (err) {
      const code = err?.code || err?.driverError?.code;
      if (code === '23505') {
        this.logger.log(`Duplicate Razorpay webhook ignored: ${params.eventId} (${eventType})`);
        return {
          received: true,
          duplicate: true,
          eventId: params.eventId,
          eventType,
        };
      }
      throw err;
    }

    try {
      let ignored = false;
      switch (eventType) {
        case 'payment.captured':
        case 'order.paid':
          await this.dataSource.transaction(async (manager) => {
            await this.handlePaymentCaptured(manager, paymentEntity, orderEntity);
          });
          break;
        case 'payment.failed':
          await this.dataSource.transaction(async (manager) => {
            await this.handlePaymentFailed(manager, paymentEntity);
          });
          break;
        case 'refund.processed':
          await this.dataSource.transaction(async (manager) => {
            await this.handleRefundProcessed(manager, refundEntity);
          });
          break;
        case 'refund.failed':
          await this.dataSource.transaction(async (manager) => {
            await this.handleRefundFailed(manager, refundEntity);
          });
          break;
        case 'payment.authorized':
          this.logger.log(
            `Payment authorized (awaiting capture): payment=${razorpayPaymentId} order=${razorpayOrderId}`,
          );
          break;
        default:
          ignored = true;
          this.logger.log(`Ignored unhandled Razorpay webhook event: ${eventType}`);
          break;
      }

      eventRecord.status = ignored
        ? WebhookEventStatus.IGNORED
        : WebhookEventStatus.PROCESSED;
      eventRecord.processedAt = new Date();
      eventRecord.errorMessage = null;
      await this.webhookEventRepo.save(eventRecord);

      return {
        received: true,
        ignored,
        eventId: params.eventId,
        eventType,
      };
    } catch (err) {
      eventRecord.status = WebhookEventStatus.FAILED;
      eventRecord.errorMessage = err?.message || 'Webhook processing error';
      eventRecord.processedAt = new Date();
      await this.webhookEventRepo.save(eventRecord);
      this.logger.error(
        `Failed processing Razorpay webhook ${params.eventId} (${eventType}): ${eventRecord.errorMessage}`,
      );
      throw err;
    }
  }

  private async handlePaymentCaptured(
    manager: EntityManager,
    paymentEntity: Record<string, any> | undefined,
    orderEntity: Record<string, any> | undefined,
  ): Promise<void> {
    const paymentRepo = manager.getRepository(Payment);
    const orderRepo = manager.getRepository(Order);
    const subRepo = manager.getRepository(Subscription);

    const razorpayOrderId: string | undefined =
      paymentEntity?.order_id || orderEntity?.id;
    const razorpayPaymentId: string | undefined = paymentEntity?.id;
    const notes = {
      ...(orderEntity?.notes || {}),
      ...(paymentEntity?.notes || {}),
    };

    if (!razorpayOrderId) {
      this.logger.warn('payment.captured/order.paid missing razorpayOrderId; skipping');
      return;
    }

    let payment = await paymentRepo.findOne({
      where: { razorpayOrderId },
    });

    const currency = String(paymentEntity?.currency || orderEntity?.currency || 'INR').toUpperCase();
    const capturedAmountPaise =
      paymentEntity?.amount !== undefined
        ? Number(paymentEntity.amount)
        : orderEntity?.amount_paid !== undefined
          ? Number(orderEntity.amount_paid)
          : undefined;
    const gatewayMethod = paymentEntity?.method
      ? String(paymentEntity.method).slice(0, 32)
      : undefined;
    const capturedAt = paymentEntity?.created_at
      ? new Date(Number(paymentEntity.created_at) * 1000)
      : new Date();

    // Resolve target Order or Subscription
    let targetOrder: Order | null = null;
    let targetSub: Subscription | null = null;

    if (payment?.paymentType === PaymentType.SUBSCRIPTION && payment.subscriptionId) {
      targetSub = await subRepo.findOne({
        where: { id: payment.subscriptionId },
        relations: { plan: true, user: true, deliveries: true },
      });
    } else if (payment?.orderId) {
      targetOrder = await orderRepo.findOne({ where: { id: payment.orderId } });
    } else if (notes.type === PaymentType.SUBSCRIPTION && notes.subscriptionId) {
      targetSub = await subRepo.findOne({
        where: { id: String(notes.subscriptionId) },
        relations: { plan: true, user: true, deliveries: true },
      });
    } else if (notes.orderId) {
      targetOrder = await orderRepo.findOne({ where: { id: String(notes.orderId) } });
    } else {
      targetOrder = await orderRepo.findOne({ where: { razorpayOrderId } });
      if (!targetOrder) {
        targetSub = await subRepo.findOne({
          where: { razorpayOrderId },
          relations: { plan: true, user: true, deliveries: true },
        });
      }
    }

    if (!targetOrder && !targetSub) {
      this.logger.warn(
        `No Order or Subscription matched Razorpay order ${razorpayOrderId}; ignoring safely`,
      );
      return;
    }

    // Create Payment record if missing (e.g., created outside current DB state)
    if (!payment) {
      payment = paymentRepo.create({
        paymentType: targetSub ? PaymentType.SUBSCRIPTION : PaymentType.ORDER,
        orderId: targetOrder?.id ?? null,
        subscriptionId: targetSub?.id ?? null,
        userId: targetSub ? targetSub.userId : targetOrder!.userId,
        amount: targetSub ? targetSub.amountPaid : targetOrder!.totalAmount,
        currency: 'INR',
        razorpayOrderId,
        status: PaymentStatus.PENDING,
      });
    }

    // Guard idempotency if already marked PAID with the exact same payment ID
    if (
      payment.status === PaymentStatus.PAID &&
      razorpayPaymentId &&
      payment.razorpayPaymentId === razorpayPaymentId
    ) {
      if (targetSub && targetSub.status === SubscriptionStatus.PENDING_PAYMENT) {
        await this.subscriptionsService.activateSubscriptionFromVerifiedPayment({
          subscriptionId: targetSub.id,
          razorpayOrderId,
          razorpayPaymentId,
          manager,
        });
      }
      return;
    }

    payment.status = PaymentStatus.PAID;
    if (razorpayPaymentId) payment.razorpayPaymentId = razorpayPaymentId;
    if (gatewayMethod) payment.gatewayMethod = gatewayMethod;
    payment.capturedAt = payment.capturedAt || capturedAt;
    payment.failureCode = undefined;
    payment.failureReason = undefined;

    // Validate currency & amount strictly
    const expectedAmountInr = Number(
      targetSub ? targetSub.amountPaid : targetOrder!.totalAmount,
    );
    const expectedAmountPaise = Math.round(expectedAmountInr * 100);
    if (currency !== 'INR') {
      payment.needsManualReview = true;
      payment.reviewNote = `Unexpected currency ${currency}; expected INR`;
      await paymentRepo.save(payment);
      this.logger.error(payment.reviewNote);
      return;
    }
    if (
      capturedAmountPaise !== undefined &&
      capturedAmountPaise !== expectedAmountPaise
    ) {
      payment.needsManualReview = true;
      payment.reviewNote = `Amount mismatch: expected ${expectedAmountPaise} paise, captured ${capturedAmountPaise} paise`;
      await paymentRepo.save(payment);
      this.logger.error(payment.reviewNote);
      return;
    }

    // Branch A: One-time Order
    if (targetOrder) {
      if (targetOrder.status === OrderStatus.CANCELLED) {
        payment.needsManualReview = true;
        payment.reviewNote = `Payment captured for cancelled order #${targetOrder.id.slice(0, 8)}`;
        await paymentRepo.save(payment);
        targetOrder.paymentStatus = PaymentStatus.PAID;
        targetOrder.razorpayOrderId = razorpayOrderId;
        if (razorpayPaymentId) {
          targetOrder.razorpayPaymentId = razorpayPaymentId;
          targetOrder.paymentId = razorpayPaymentId;
        }
        await orderRepo.save(targetOrder);
        this.logger.warn(payment.reviewNote);
        return;
      }

      if (
        targetOrder.paymentStatus === PaymentStatus.PAID &&
        targetOrder.razorpayPaymentId &&
        razorpayPaymentId &&
        targetOrder.razorpayPaymentId !== razorpayPaymentId
      ) {
        payment.needsManualReview = true;
        payment.reviewNote = `Duplicate captured payment for already-paid order #${targetOrder.id.slice(0, 8)}`;
        await paymentRepo.save(payment);
        this.logger.warn(payment.reviewNote);
        return;
      }

      await paymentRepo.save(payment);
      targetOrder.paymentStatus = PaymentStatus.PAID;
      targetOrder.razorpayOrderId = razorpayOrderId;
      if (razorpayPaymentId) {
        targetOrder.razorpayPaymentId = razorpayPaymentId;
        targetOrder.paymentId = razorpayPaymentId;
      }
      // Never regress PREPARING / OUT_FOR_DELIVERY / DELIVERED
      if (targetOrder.status === OrderStatus.PENDING) {
        targetOrder.status = OrderStatus.CONFIRMED;
      }
      await orderRepo.save(targetOrder);
      this.whatsappService?.notifyOrderConfirmed(targetOrder);
      this.logger.log(
        `Webhook confirmed order #${targetOrder.id} (payment=${razorpayPaymentId})`,
      );
      return;
    }

    // Branch B: Subscription Pass
    if (targetSub) {
      if (targetSub.status === SubscriptionStatus.CANCELLED) {
        payment.needsManualReview = true;
        payment.reviewNote = `Payment captured for cancelled subscription #${targetSub.id.slice(0, 8)}`;
        await paymentRepo.save(payment);
        this.logger.warn(payment.reviewNote);
        return;
      }

      if (
        (targetSub.status === SubscriptionStatus.ACTIVE ||
          targetSub.status === SubscriptionStatus.PAUSED ||
          targetSub.status === SubscriptionStatus.COMPLETED) &&
        targetSub.razorpayPaymentId &&
        razorpayPaymentId &&
        targetSub.razorpayPaymentId !== razorpayPaymentId
      ) {
        payment.needsManualReview = true;
        payment.reviewNote = `Duplicate captured payment for already-active subscription #${targetSub.id.slice(0, 8)}`;
        await paymentRepo.save(payment);
        this.logger.warn(payment.reviewNote);
        return;
      }

      await paymentRepo.save(payment);
      const activation =
        await this.subscriptionsService.activateSubscriptionFromVerifiedPayment({
          subscriptionId: targetSub.id,
          razorpayOrderId,
          razorpayPaymentId: razorpayPaymentId || targetSub.razorpayPaymentId || razorpayOrderId,
          manager,
        });
      if (activation.cancelled) {
        payment.needsManualReview = true;
        payment.reviewNote = `Subscription #${targetSub.id.slice(0, 8)} cancelled during activation`;
        await paymentRepo.save(payment);
      } else {
        this.logger.log(
          `Webhook activated subscription #${targetSub.id} (alreadyActive=${activation.alreadyActive})`,
        );
      }
    }
  }

  private async handlePaymentFailed(
    manager: EntityManager,
    paymentEntity: Record<string, any> | undefined,
  ): Promise<void> {
    const paymentRepo = manager.getRepository(Payment);
    const orderRepo = manager.getRepository(Order);
    const subRepo = manager.getRepository(Subscription);

    const razorpayOrderId: string | undefined = paymentEntity?.order_id;
    const razorpayPaymentId: string | undefined = paymentEntity?.id;
    if (!razorpayOrderId) return;

    const payment = await paymentRepo.findOne({ where: { razorpayOrderId } });
    if (!payment) {
      this.logger.log(`payment.failed for unknown Razorpay order ${razorpayOrderId}; ignoring`);
      return;
    }

    // Never downgrade an already-PAID or REFUNDED payment (stale retry attempt)
    if (
      payment.status === PaymentStatus.PAID ||
      payment.status === PaymentStatus.REFUNDED
    ) {
      this.logger.log(
        `Ignored payment.failed for already-${payment.status} order ${razorpayOrderId}`,
      );
      return;
    }

    payment.status = PaymentStatus.FAILED;
    if (razorpayPaymentId && !payment.razorpayPaymentId) {
      payment.razorpayPaymentId = razorpayPaymentId;
    }
    if (paymentEntity?.method) {
      payment.gatewayMethod = String(paymentEntity.method).slice(0, 32);
    }
    payment.failureCode = paymentEntity?.error_code
      ? String(paymentEntity.error_code).slice(0, 100)
      : undefined;
    payment.failureReason =
      paymentEntity?.error_description ||
      paymentEntity?.error_reason ||
      'Payment failed at gateway';
    await paymentRepo.save(payment);

    if (payment.orderId) {
      const order = await orderRepo.findOne({ where: { id: payment.orderId } });
      if (order && order.paymentStatus === PaymentStatus.PENDING) {
        order.paymentStatus = PaymentStatus.FAILED;
        await orderRepo.save(order);
      }
    }

    if (payment.subscriptionId) {
      const sub = await subRepo.findOne({ where: { id: payment.subscriptionId } });
      if (
        sub &&
        sub.status === SubscriptionStatus.PENDING_PAYMENT &&
        sub.razorpayOrderId === razorpayOrderId
      ) {
        sub.paymentStatus = PaymentStatus.FAILED;
        await subRepo.save(sub);
      }
    }
  }

  private async handleRefundProcessed(
    manager: EntityManager,
    refundEntity: Record<string, any> | undefined,
  ): Promise<void> {
    const paymentRepo = manager.getRepository(Payment);
    const orderRepo = manager.getRepository(Order);
    const subRepo = manager.getRepository(Subscription);

    const razorpayPaymentId: string | undefined = refundEntity?.payment_id;
    const razorpayRefundId: string | undefined = refundEntity?.id;
    if (!razorpayPaymentId) return;

    const payment = await paymentRepo.findOne({ where: { razorpayPaymentId } });
    if (!payment) {
      this.logger.warn(
        `refund.processed for unknown payment ${razorpayPaymentId}; skipping`,
      );
      return;
    }

    if (razorpayRefundId && payment.razorpayRefundId === razorpayRefundId) {
      return;
    }

    const refundInr = Number((Number(refundEntity?.amount || 0) / 100).toFixed(2));
    const totalRefunded = Number(
      (Number(payment.amountRefunded || 0) + refundInr).toFixed(2),
    );
    const paymentTotal = Number(payment.amount);

    payment.amountRefunded = Math.min(paymentTotal, totalRefunded);
    if (razorpayRefundId) payment.razorpayRefundId = razorpayRefundId;

    const isFullRefund = totalRefunded >= paymentTotal;
    if (isFullRefund) {
      payment.status = PaymentStatus.REFUNDED;
      payment.needsManualReview = false;
      payment.reviewNote = `Full refund processed (${razorpayRefundId || 'refund'})`;
    } else {
      payment.reviewNote = `Partial refund processed: ₹${payment.amountRefunded.toFixed(2)} of ₹${paymentTotal.toFixed(2)}`;
    }
    await paymentRepo.save(payment);

    if (isFullRefund) {
      if (payment.orderId) {
        const order = await orderRepo.findOne({ where: { id: payment.orderId } });
        if (order) {
          order.paymentStatus = PaymentStatus.REFUNDED;
          if (order.status !== OrderStatus.DELIVERED) {
            order.status = OrderStatus.CANCELLED;
          }
          await orderRepo.save(order);
          this.whatsappService?.notifyOrderStatusChanged(order);
        }
      }

      if (payment.subscriptionId) {
        const sub = await subRepo.findOne({ where: { id: payment.subscriptionId } });
        if (sub) {
          sub.paymentStatus = PaymentStatus.REFUNDED;
          sub.status = SubscriptionStatus.CANCELLED;
          await subRepo.save(sub);
        }
      }
    }

    this.logger.log(
      `Processed ${isFullRefund ? 'full' : 'partial'} refund ₹${refundInr} for payment ${razorpayPaymentId}`,
    );
  }

  private async handleRefundFailed(
    manager: EntityManager,
    refundEntity: Record<string, any> | undefined,
  ): Promise<void> {
    const paymentRepo = manager.getRepository(Payment);
    const razorpayPaymentId: string | undefined = refundEntity?.payment_id;
    if (!razorpayPaymentId) return;

    const payment = await paymentRepo.findOne({ where: { razorpayPaymentId } });
    if (!payment) return;

    payment.needsManualReview = true;
    payment.reviewNote = `Refund failed (${refundEntity?.id || 'unknown'}): ${refundEntity?.notes?.reason || refundEntity?.status || 'check Razorpay Dashboard'}`;
    await paymentRepo.save(payment);
    this.logger.error(payment.reviewNote);
  }
}
