import {
  Injectable,
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,
  Optional,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import Razorpay from 'razorpay';
import * as crypto from 'crypto';
import { Payment, PaymentType } from './entities/payment.entity';
import { OrdersService } from '../orders/orders.service';
import { PaymentStatus, OrderStatus } from '../orders/entities/order.entity';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { PaymentOrderResponse } from './dto/payment-order.response';
import { VerifyPaymentInput } from './dto/verify-payment.input';
import { VerifyPaymentResponse } from './dto/verify-payment.response';

const SIMULATION_PREFIXES = ['order_sim_', 'order_mock_', 'sub_sim_', 'sub_mock_'];

function isPlaceholderCredential(value: string | undefined): boolean {
  if (!value) return true;
  const normalized = value.trim().toLowerCase();
  return (
    normalized === '' ||
    normalized.includes('placeholder') ||
    normalized.includes('your_razorpay') ||
    normalized.includes('your-razorpay') ||
    normalized.includes('change-me')
  );
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private razorpay: Razorpay | null = null;
  private readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;
  private readonly configured: boolean;
  private readonly webhookConfigured: boolean;

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    private readonly ordersService: OrdersService,
    private readonly configService: ConfigService,
    @Optional()
    private readonly whatsappService?: WhatsAppService,
  ) {
    this.keyId = (this.configService.get<string>('RAZORPAY_KEY_ID') ?? '').trim();
    this.keySecret = (this.configService.get<string>('RAZORPAY_KEY_SECRET') ?? '').trim();
    this.webhookSecret = (
      this.configService.get<string>('RAZORPAY_WEBHOOK_SECRET') ?? ''
    ).trim();

    this.configured =
      !isPlaceholderCredential(this.keyId) &&
      !isPlaceholderCredential(this.keySecret) &&
      (this.keyId.startsWith('rzp_test_') || this.keyId.startsWith('rzp_live_'));

    this.webhookConfigured = !isPlaceholderCredential(this.webhookSecret);

    if (this.configured) {
      try {
        this.razorpay = new Razorpay({
          key_id: this.keyId,
          key_secret: this.keySecret,
        });
        const mode = this.keyId.startsWith('rzp_live_') ? 'LIVE' : 'TEST';
        this.logger.log(`Razorpay SDK initialized in ${mode} mode`);
      } catch (e) {
        this.logger.error(`Failed to initialize Razorpay SDK: ${e?.message || e}`);
        this.razorpay = null;
      }
    } else {
      this.logger.warn(
        'Razorpay credentials are missing or placeholder; running in simulation mode',
      );
    }

    if (this.webhookConfigured) {
      this.logger.log('Razorpay webhook signature verification is enabled');
    } else {
      this.logger.warn(
        'RAZORPAY_WEBHOOK_SECRET is not configured; webhook endpoint will reject requests until set',
      );
    }
  }

  isRazorpayConfigured(): boolean {
    return this.configured && this.razorpay !== null;
  }

  isWebhookConfigured(): boolean {
    return this.webhookConfigured;
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
    if (!this.webhookConfigured || !signature || !rawBody) {
      return false;
    }

    const generatedSignature = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(rawBody)
      .digest('hex');

    const expectedBuf = Buffer.from(generatedSignature, 'utf8');
    const receivedBuf = Buffer.from(signature, 'utf8');
    if (expectedBuf.length !== receivedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, receivedBuf);
  }

  private isSimulatedOrderId(razorpayOrderId: string): boolean {
    return SIMULATION_PREFIXES.some((prefix) => razorpayOrderId.startsWith(prefix));
  }

  private verifySignature(
    razorpayOrderId: string,
    razorpayPaymentId: string,
    razorpaySignature: string,
  ): boolean {
    if (!razorpaySignature) return false;

    const generatedSignature = crypto
      .createHmac('sha256', this.keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const expectedBuf = Buffer.from(generatedSignature, 'utf8');
    const receivedBuf = Buffer.from(razorpaySignature, 'utf8');
    if (expectedBuf.length !== receivedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedBuf, receivedBuf);
  }

  private async createGatewayOrder(params: {
    amountInPaise: number;
    receipt: string;
    notes: Record<string, string>;
    simulationPrefix: 'order_sim_' | 'sub_sim_';
  }): Promise<string> {
    if (!this.isRazorpayConfigured()) {
      if (this.configured) {
        throw new InternalServerErrorException('Razorpay client is unavailable');
      }
      return `${params.simulationPrefix}${Date.now()}`;
    }

    try {
      const rzpOrder = await this.razorpay!.orders.create({
        amount: params.amountInPaise,
        currency: 'INR',
        receipt: params.receipt.slice(0, 40),
        notes: params.notes,
      });
      return rzpOrder.id;
    } catch (err) {
      const detail = err?.error?.description || err?.message || 'Unknown Razorpay error';
      this.logger.error(`Razorpay order creation failed: ${detail}`);
      throw new BadRequestException(`Unable to create Razorpay order: ${detail}`);
    }
  }

  private validatePaymentVerification(params: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): boolean {
    if (this.isSimulatedOrderId(params.razorpayOrderId)) {
      if (this.isRazorpayConfigured()) {
        this.logger.warn(
          `Rejected simulated order ID ${params.razorpayOrderId} while Razorpay is configured`,
        );
        return false;
      }
      return true;
    }

    if (!this.isRazorpayConfigured()) {
      this.logger.warn(
        `Cannot verify live Razorpay order ID ${params.razorpayOrderId} without credentials`,
      );
      return false;
    }

    return this.verifySignature(
      params.razorpayOrderId,
      params.razorpayPaymentId,
      params.razorpaySignature,
    );
  }

  async createPaymentOrder(
    orderId: string,
    userId: string,
  ): Promise<PaymentOrderResponse> {
    const order = await this.ordersService.findById(orderId, userId);

    if (!order) {
      throw new NotFoundException(`Order #${orderId} not found`);
    }

    if (order.paymentStatus === PaymentStatus.PAID) {
      throw new BadRequestException(`Order #${orderId} is already paid`);
    }

    const amountInPaise = Math.round(Number(order.totalAmount) * 100);
    if (amountInPaise <= 0) {
      throw new BadRequestException('Order amount must be greater than zero');
    }

    const razorpayOrderId = await this.createGatewayOrder({
      amountInPaise,
      receipt: `ord_${order.id.slice(0, 8)}_${Date.now()}`,
      notes: {
        type: PaymentType.ORDER,
        orderId: order.id,
        userId,
      },
      simulationPrefix: 'order_sim_',
    });

    const payment = this.paymentRepository.create({
      paymentType: PaymentType.ORDER,
      orderId: order.id,
      subscriptionId: null,
      userId,
      amount: order.totalAmount,
      currency: 'INR',
      razorpayOrderId,
      status: PaymentStatus.PENDING,
    });
    await this.paymentRepository.save(payment);

    await this.ordersService.updatePaymentInfo(order.id, {
      razorpayOrderId,
    });

    this.logger.log(`Created payment order ${razorpayOrderId} for order #${order.id}`);

    return {
      razorpayOrderId,
      amount: amountInPaise,
      currency: 'INR',
      keyId: this.isRazorpayConfigured() ? this.keyId : 'rzp_test_placeholder',
    };
  }

  async verifyPayment(
    input: VerifyPaymentInput,
    userId: string,
  ): Promise<VerifyPaymentResponse> {
    const order = await this.ordersService.findById(input.orderId, userId);
    if (!order) {
      throw new NotFoundException(`Order #${input.orderId} not found`);
    }

    if (
      order.paymentStatus === PaymentStatus.PAID &&
      order.razorpayPaymentId === input.razorpayPaymentId
    ) {
      return {
        success: true,
        orderId: order.id,
        paymentId: input.razorpayPaymentId,
      };
    }

    if (order.razorpayOrderId && order.razorpayOrderId !== input.razorpayOrderId) {
      throw new BadRequestException('Razorpay order ID does not match this order');
    }

    const isValid = this.validatePaymentVerification({
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      razorpaySignature: input.razorpaySignature,
    });

    let payment = await this.paymentRepository.findOne({
      where: { razorpayOrderId: input.razorpayOrderId },
    });

    if (!payment) {
      payment = this.paymentRepository.create({
        paymentType: PaymentType.ORDER,
        orderId: order.id,
        subscriptionId: null,
        userId,
        amount: order.totalAmount,
        currency: 'INR',
        razorpayOrderId: input.razorpayOrderId,
      });
    }

    if (!isValid) {
      if (payment.status !== PaymentStatus.PAID) {
        payment.status = PaymentStatus.FAILED;
        payment.razorpayPaymentId = input.razorpayPaymentId;
        payment.failureCode = 'INVALID_SIGNATURE';
        payment.failureReason = 'Invalid payment signature';
        await this.paymentRepository.save(payment);
      }
      if (order.paymentStatus === PaymentStatus.PENDING) {
        await this.ordersService.updatePaymentInfo(order.id, {
          paymentStatus: PaymentStatus.FAILED,
        });
      }
      throw new BadRequestException('Invalid payment signature');
    }

    if (order.status === OrderStatus.CANCELLED) {
      payment.status = PaymentStatus.PAID;
      payment.razorpayPaymentId = input.razorpayPaymentId;
      payment.razorpaySignature = input.razorpaySignature;
      payment.capturedAt = payment.capturedAt || new Date();
      payment.failureCode = undefined;
      payment.failureReason = undefined;
      payment.needsManualReview = true;
      payment.reviewNote = `Payment captured for cancelled order #${order.id.slice(0, 8)}`;
      await this.paymentRepository.save(payment);
      await this.ordersService.updatePaymentInfo(order.id, {
        razorpayOrderId: input.razorpayOrderId,
        razorpayPaymentId: input.razorpayPaymentId,
        paymentStatus: PaymentStatus.PAID,
      });
      this.logger.warn(payment.reviewNote);
      return {
        success: true,
        orderId: order.id,
        paymentId: input.razorpayPaymentId,
      };
    }

    payment.status = PaymentStatus.PAID;
    payment.razorpayPaymentId = input.razorpayPaymentId;
    payment.razorpaySignature = input.razorpaySignature;
    payment.capturedAt = payment.capturedAt || new Date();
    payment.failureCode = undefined;
    payment.failureReason = undefined;
    await this.paymentRepository.save(payment);

    const updatedOrder = await this.ordersService.updatePaymentInfo(order.id, {
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      paymentStatus: PaymentStatus.PAID,
      status: OrderStatus.CONFIRMED,
      onlyAdvanceFromPending: true,
    });

    if (updatedOrder) {
      this.whatsappService?.notifyOrderConfirmed(updatedOrder);
    }

    this.logger.log(`Payment verified for order #${order.id} (Payment: ${input.razorpayPaymentId})`);

    return {
      success: true,
      orderId: order.id,
      paymentId: input.razorpayPaymentId,
    };
  }

  async initiateSubscriptionPayment(params: {
    subscriptionId: string;
    userId: string;
    amount: number;
    planId: string;
    planSlug: string;
  }): Promise<PaymentOrderResponse> {
    const amountInPaise = Math.round(Number(params.amount) * 100);
    if (amountInPaise <= 0) {
      throw new BadRequestException('Subscription amount must be greater than zero');
    }

    const razorpayOrderId = await this.createGatewayOrder({
      amountInPaise,
      receipt: `sub_${params.subscriptionId.slice(0, 8)}_${Date.now()}`,
      notes: {
        type: PaymentType.SUBSCRIPTION,
        subscriptionId: params.subscriptionId,
        planId: params.planId,
        planSlug: params.planSlug,
        userId: params.userId,
      },
      simulationPrefix: 'sub_sim_',
    });

    const payment = this.paymentRepository.create({
      paymentType: PaymentType.SUBSCRIPTION,
      orderId: null,
      subscriptionId: params.subscriptionId,
      userId: params.userId,
      amount: params.amount,
      currency: 'INR',
      razorpayOrderId,
      status: PaymentStatus.PENDING,
    });
    await this.paymentRepository.save(payment);

    this.logger.log(
      `Created subscription payment order ${razorpayOrderId} for subscription #${params.subscriptionId}`,
    );

    return {
      razorpayOrderId,
      amount: amountInPaise,
      currency: 'INR',
      keyId: this.isRazorpayConfigured() ? this.keyId : 'rzp_test_placeholder',
    };
  }

  async confirmSubscriptionPayment(params: {
    subscriptionId: string;
    expectedRazorpayOrderId?: string;
    userId: string;
    amount: number;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): Promise<Payment> {
    if (
      params.expectedRazorpayOrderId &&
      params.expectedRazorpayOrderId !== params.razorpayOrderId
    ) {
      throw new BadRequestException('Razorpay order ID does not match this subscription');
    }

    let payment = await this.paymentRepository.findOne({
      where: { razorpayOrderId: params.razorpayOrderId },
    });

    if (
      payment &&
      payment.status === PaymentStatus.PAID &&
      payment.razorpayPaymentId === params.razorpayPaymentId &&
      payment.subscriptionId === params.subscriptionId
    ) {
      return payment;
    }

    if (payment && payment.subscriptionId && payment.subscriptionId !== params.subscriptionId) {
      throw new BadRequestException('Payment order belongs to a different subscription');
    }

    const isValid = this.validatePaymentVerification({
      razorpayOrderId: params.razorpayOrderId,
      razorpayPaymentId: params.razorpayPaymentId,
      razorpaySignature: params.razorpaySignature,
    });

    if (!payment) {
      payment = this.paymentRepository.create({
        paymentType: PaymentType.SUBSCRIPTION,
        orderId: null,
        subscriptionId: params.subscriptionId,
        userId: params.userId,
        amount: params.amount,
        currency: 'INR',
        razorpayOrderId: params.razorpayOrderId,
      });
    }

    if (!isValid) {
      if (payment.status !== PaymentStatus.PAID) {
        payment.status = PaymentStatus.FAILED;
        payment.razorpayPaymentId = params.razorpayPaymentId;
        payment.failureCode = 'INVALID_SIGNATURE';
        payment.failureReason = 'Invalid payment signature';
        await this.paymentRepository.save(payment);
      }
      throw new BadRequestException('Invalid payment signature');
    }

    payment.paymentType = PaymentType.SUBSCRIPTION;
    payment.subscriptionId = params.subscriptionId;
    payment.status = PaymentStatus.PAID;
    payment.razorpayPaymentId = params.razorpayPaymentId;
    payment.razorpaySignature = params.razorpaySignature;
    payment.capturedAt = payment.capturedAt || new Date();
    payment.failureCode = undefined;
    payment.failureReason = undefined;
    await this.paymentRepository.save(payment);

    this.logger.log(
      `Subscription payment verified for subscription #${params.subscriptionId} (Payment: ${params.razorpayPaymentId})`,
    );

    return payment;
  }

  async findAll(): Promise<Payment[]> {
    return this.paymentRepository.find({
      relations: {
        order: true,
        subscription: { plan: true },
        user: true,
      },
      order: { createdAt: 'DESC' },
    });
  }
}
