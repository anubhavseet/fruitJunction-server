import {
  Injectable,
  OnModuleInit,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Optional,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SubscriptionPlan } from './entities/subscription-plan.entity';
import {
  Subscription,
  SubscriptionStatus,
} from './entities/subscription.entity';
import {
  SubscriptionDelivery,
  DeliveryStatus,
} from './entities/subscription-delivery.entity';
import { PaymentStatus } from '../orders/entities/order.entity';
import { PaymentsService } from '../payments/payments.service';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { CreateSubscriptionInput } from './dto/create-subscription.input';
import { CreateSubscriptionResponse } from './dto/create-subscription.response';
import { VerifySubscriptionPaymentInput } from './dto/verify-subscription-payment.input';
import { UpdateSubscriptionDeliveryInput } from './dto/update-subscription-delivery.input';
import { UpdateSubscriptionPreferencesInput } from './dto/update-subscription-preferences.input';

const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const CUTOFF_HOUR_IST = 20; // 8:00 PM IST cutoff for next-day changes

@Injectable()
export class SubscriptionsService implements OnModuleInit {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    @InjectRepository(SubscriptionPlan)
    private readonly planRepository: Repository<SubscriptionPlan>,
    @InjectRepository(Subscription)
    private readonly subscriptionRepository: Repository<Subscription>,
    @InjectRepository(SubscriptionDelivery)
    private readonly deliveryRepository: Repository<SubscriptionDelivery>,
    private readonly paymentsService: PaymentsService,
    @Optional()
    private readonly whatsappService?: WhatsAppService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.seedDefaultPlans();
  }

  private async seedDefaultPlans(): Promise<void> {
    const count = await this.planRepository.count();
    if (count > 0) return;

    const defaults: Partial<SubscriptionPlan>[] = [
      {
        slug: 'trial-7-day',
        name: '7-Day Fresh Trial',
        tag: 'Starter Box',
        badge: 'Try First',
        description:
          'Experience Fruit Junction freshness with 7 mornings of rotating fruit bowls and cold-pressed juices.',
        price: 799,
        periodLabel: '7 days',
        durationDays: 7,
        deliveryDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
        features: [
          'Rotating seasonal fruit bowls + fresh juices',
          'No sugar, no preservatives, packed same morning',
          'Delivered between 6:00–9:00 AM across Kolkata',
          'Easy skip/pause before 8:00 PM',
        ],
        popular: false,
        sortOrder: 1,
      },
      {
        slug: 'solo-morning',
        name: 'Solo Morning',
        tag: 'Daily Habit',
        description:
          'Perfect for students and solo professionals: one fresh cut-fruit bowl or juice every morning.',
        price: 1999,
        periodLabel: 'month',
        durationDays: 26,
        deliveryDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
        features: [
          '26 morning deliveries (Mon–Sat)',
          'Choice of daily cut-fruit bowl or 300 ml juice',
          'Zero added sugar & hygienically sealed',
          'Skip/pause anytime before 8:00 PM with auto rollover',
        ],
        popular: false,
        sortOrder: 2,
      },
      {
        slug: 'health-routine',
        name: 'Health Routine',
        tag: 'Most Popular',
        badge: 'Most Popular',
        description:
          'Our flagship morning subscription: daily fruit box plus rotating salads, smoothies, and detox juices.',
        price: 3000,
        periodLabel: 'month',
        durationDays: 26,
        deliveryDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
        features: [
          '26 morning deliveries (~₹115/day)',
          'Daily fresh fruit box + salad/smoothie/juice rotation',
          'Packed fresh every morning with date stamp',
          'Pause or skip days anytime — days roll over automatically',
          'Free doorstep delivery in active Kolkata zones',
        ],
        popular: true,
        sortOrder: 3,
      },
      {
        slug: 'family-basket',
        name: 'Family Basket',
        tag: 'Households',
        badge: 'Best Value',
        description:
          'Designed for families in gated societies: generous daily fruit bowls, juices, and whole seasonal fruit restocks.',
        price: 5499,
        periodLabel: 'month',
        durationDays: 26,
        deliveryDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
        features: [
          '26 family-sized morning deliveries (Mon–Sat)',
          'Whole seasonal fruits + fresh juices & bowls',
          'Priority 6:00–8:00 AM delivery slot',
          'Flexible skip/pause with automatic end-date extension',
        ],
        popular: false,
        sortOrder: 4,
      },
    ];

    await this.planRepository.save(defaults.map((p) => this.planRepository.create(p)));
    this.logger.log('Seeded 4 default Fruit Junction subscription plans');
  }

  // ---- IST Date Helpers (timezone-safe YYYY-MM-DD math) ----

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

  private addDays(dateStr: string, days: number): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    return dt.toISOString().slice(0, 10);
  }

  private isAllowedDay(dateStr: string, allowedDays: string[]): boolean {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const code = DAY_CODES[dt.getUTCDay()];
    return allowedDays.includes(code);
  }

  getMinStartDateIso(allowedDays: string[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']): string {
    const { dateStr: todayIst, hour } = this.getIstNowParts();
    let cursor =
      hour >= CUTOFF_HOUR_IST
        ? this.addDays(todayIst, 2)
        : this.addDays(todayIst, 1);
    let safety = 0;
    while (!this.isAllowedDay(cursor, allowedDays) && safety < 14) {
      cursor = this.addDays(cursor, 1);
      safety++;
    }
    return cursor;
  }

  private generateDeliveryDates(
    startDate: string,
    count: number,
    allowedDays: string[],
  ): string[] {
    const dates: string[] = [];
    let cursor = startDate;
    let safety = 0;
    while (dates.length < count && safety < 365) {
      if (this.isAllowedDay(cursor, allowedDays)) {
        dates.push(cursor);
      }
      cursor = this.addDays(cursor, 1);
      safety++;
    }
    return dates;
  }

  private assertBeforeCutoff(deliveryDate: string): void {
    const { dateStr: todayIst, hour } = this.getIstNowParts();
    const tomorrowIst = this.addDays(todayIst, 1);

    if (deliveryDate <= todayIst) {
      throw new BadRequestException('Past or same-day deliveries cannot be changed.');
    }
    if (deliveryDate === tomorrowIst && hour >= CUTOFF_HOUR_IST) {
      throw new BadRequestException(
        'Cutoff passed (8:00 PM IST). Tomorrow’s delivery is already being prepped.',
      );
    }
  }

  private async refreshSubscriptionCounters(subscriptionId: string): Promise<Subscription> {
    const sub = await this.subscriptionRepository.findOne({
      where: { id: subscriptionId },
      relations: { deliveries: true, plan: true, user: true },
    });
    if (!sub) {
      throw new NotFoundException(`Subscription #${subscriptionId} not found`);
    }

    const deliveredCount = sub.deliveries.filter(
      (d) => d.status === DeliveryStatus.DELIVERED,
    ).length;
    const remainingCount = sub.deliveries.filter(
      (d) =>
        d.status === DeliveryStatus.SCHEDULED ||
        d.status === DeliveryStatus.OUT_FOR_DELIVERY,
    ).length;

    sub.completedDeliveries = deliveredCount;
    sub.remainingDeliveries = remainingCount;

    const scheduledDates = sub.deliveries
      .filter((d) => d.status !== DeliveryStatus.SKIPPED)
      .map((d) => d.deliveryDate)
      .sort();
    if (scheduledDates.length > 0) {
      sub.endDate = scheduledDates[scheduledDates.length - 1];
    }

    if (
      sub.status === SubscriptionStatus.ACTIVE &&
      remainingCount === 0 &&
      deliveredCount >= sub.totalDeliveries
    ) {
      sub.status = SubscriptionStatus.COMPLETED;
    }

    await this.subscriptionRepository.save(sub);
    sub.deliveries.sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
    return sub;
  }

  // ---- Public & Customer Queries ----

  async getActivePlans(): Promise<SubscriptionPlan[]> {
    return this.planRepository.find({
      where: { isActive: true },
      order: { sortOrder: 'ASC' },
    });
  }

  async getPlanBySlug(slug: string): Promise<SubscriptionPlan> {
    const plan = await this.planRepository.findOne({
      where: { slug, isActive: true },
    });
    if (!plan) {
      throw new NotFoundException(`Subscription plan "${slug}" not found`);
    }
    return plan;
  }

  async getUserSubscriptions(userId: string): Promise<Subscription[]> {
    const subs = await this.subscriptionRepository.find({
      where: { userId },
      relations: { plan: true, user: true, deliveries: true },
      order: { createdAt: 'DESC' },
    });
    for (const s of subs) {
      s.deliveries.sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
    }
    return subs;
  }

  // ---- Customer Mutations ----

  async createSubscription(
    userId: string,
    input: CreateSubscriptionInput,
  ): Promise<CreateSubscriptionResponse> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) {
      throw new BadRequestException('Start date must be in YYYY-MM-DD format');
    }

    const plan = await this.planRepository.findOne({
      where: { id: input.planId, isActive: true },
    });
    if (!plan) {
      throw new NotFoundException('Selected subscription plan not found');
    }

    const { dateStr: todayIst, hour } = this.getIstNowParts();
    const minStartDate =
      hour >= CUTOFF_HOUR_IST
        ? this.addDays(todayIst, 2)
        : this.addDays(todayIst, 1);

    const startDate =
      input.startDate < minStartDate ? minStartDate : input.startDate;

    const previewDates = this.generateDeliveryDates(
      startDate,
      plan.durationDays,
      plan.deliveryDays,
    );
    const actualStart = previewDates[0] || startDate;
    const actualEnd = previewDates[previewDates.length - 1] || startDate;

    const subscription = this.subscriptionRepository.create({
      userId,
      planId: plan.id,
      status: SubscriptionStatus.PENDING_PAYMENT,
      startDate: actualStart,
      endDate: actualEnd,
      totalDeliveries: plan.durationDays,
      completedDeliveries: 0,
      remainingDeliveries: plan.durationDays,
      timeSlot: input.timeSlot,
      deliveryAddress: input.deliveryAddress.trim(),
      pincode: input.pincode.trim(),
      notes: input.notes?.trim() || undefined,
      amountPaid: plan.price,
      paymentStatus: PaymentStatus.PENDING,
    });

    const saved = await this.subscriptionRepository.save(subscription);

    let paymentOrder;
    try {
      paymentOrder = await this.paymentsService.initiateSubscriptionPayment({
        subscriptionId: saved.id,
        userId,
        amount: plan.price,
        planId: plan.id,
        planSlug: plan.slug,
      });
    } catch (err) {
      await this.subscriptionRepository.delete(saved.id);
      throw err;
    }

    saved.razorpayOrderId = paymentOrder.razorpayOrderId;
    await this.subscriptionRepository.save(saved);

    const full = await this.subscriptionRepository.findOne({
      where: { id: saved.id },
      relations: { plan: true, user: true, deliveries: true },
    });

    return {
      subscription: full!,
      razorpayOrderId: paymentOrder.razorpayOrderId,
      amount: paymentOrder.amount,
      currency: paymentOrder.currency,
      keyId: paymentOrder.keyId,
    };
  }

  async retrySubscriptionPayment(
    userId: string,
    subscriptionId: string,
  ): Promise<CreateSubscriptionResponse> {
    const sub = await this.subscriptionRepository.findOne({
      where: { id: subscriptionId },
      relations: { plan: true, user: true, deliveries: true },
    });
    if (!sub) {
      throw new NotFoundException('Subscription not found');
    }
    if (sub.userId !== userId) {
      throw new ForbiddenException('Not authorized for this subscription');
    }
    if (sub.status !== SubscriptionStatus.PENDING_PAYMENT) {
      throw new BadRequestException(
        'Only pending-payment subscriptions can be paid again',
      );
    }
    if (sub.paymentStatus === PaymentStatus.PAID) {
      throw new BadRequestException('This subscription is already paid');
    }

    const paymentOrder = await this.paymentsService.initiateSubscriptionPayment({
      subscriptionId: sub.id,
      userId,
      amount: sub.amountPaid,
      planId: sub.planId,
      planSlug: sub.plan.slug,
    });

    sub.razorpayOrderId = paymentOrder.razorpayOrderId;
    sub.paymentStatus = PaymentStatus.PENDING;
    await this.subscriptionRepository.save(sub);

    return {
      subscription: sub,
      razorpayOrderId: paymentOrder.razorpayOrderId,
      amount: paymentOrder.amount,
      currency: paymentOrder.currency,
      keyId: paymentOrder.keyId,
    };
  }

  async cancelSubscription(
    userId: string,
    subscriptionId: string,
  ): Promise<Subscription> {
    const sub = await this.subscriptionRepository.findOne({
      where: { id: subscriptionId },
      relations: { plan: true, user: true, deliveries: true },
    });
    if (!sub) {
      throw new NotFoundException('Subscription not found');
    }
    if (sub.userId !== userId) {
      throw new ForbiddenException('Not authorized for this subscription');
    }
    if (sub.status !== SubscriptionStatus.PENDING_PAYMENT) {
      throw new BadRequestException(
        'Only unpaid pending subscriptions can be cancelled directly. Please pause active subscriptions or contact support.',
      );
    }

    sub.status = SubscriptionStatus.CANCELLED;
    await this.subscriptionRepository.save(sub);
    return sub;
  }

  async activateSubscriptionFromVerifiedPayment(params: {
    subscriptionId: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    manager?: {
      getRepository: <T>(entity: new () => T) => Repository<any>;
    };
  }): Promise<{ subscription: Subscription; alreadyActive: boolean; cancelled: boolean }> {
    const subRepo = params.manager
      ? params.manager.getRepository(Subscription)
      : this.subscriptionRepository;
    const deliveryRepo = params.manager
      ? params.manager.getRepository(SubscriptionDelivery)
      : this.deliveryRepository;

    const sub = await subRepo.findOne({
      where: { id: params.subscriptionId },
      relations: { plan: true, user: true, deliveries: true },
    });
    if (!sub) {
      throw new NotFoundException('Subscription not found');
    }

    if (sub.status === SubscriptionStatus.CANCELLED) {
      return { subscription: sub, alreadyActive: false, cancelled: true };
    }

    if (
      sub.status === SubscriptionStatus.ACTIVE ||
      sub.status === SubscriptionStatus.PAUSED ||
      sub.status === SubscriptionStatus.COMPLETED
    ) {
      return { subscription: sub, alreadyActive: true, cancelled: false };
    }

    // Recompute startDate forward if delayed payment arrived after original startDate passed
    const minStartDate = this.getMinStartDateIso(sub.plan.deliveryDays);
    if (sub.startDate < minStartDate) {
      sub.startDate = minStartDate;
      this.logger.log(
        `Rolled delayed subscription #${sub.id} startDate forward to ${minStartDate}`,
      );
    }

    const dates = this.generateDeliveryDates(
      sub.startDate,
      sub.totalDeliveries,
      sub.plan.deliveryDays,
    );
    if (dates.length > 0) {
      sub.startDate = dates[0];
      sub.endDate = dates[dates.length - 1];
    }

    sub.paymentStatus = PaymentStatus.PAID;
    sub.razorpayOrderId = params.razorpayOrderId;
    sub.razorpayPaymentId = params.razorpayPaymentId;
    sub.status = SubscriptionStatus.ACTIVE;
    await subRepo.save(sub);

    // Generate daily delivery rows idempotently (safe under concurrent webhook + client verify)
    if (!sub.deliveries || sub.deliveries.length === 0) {
      const rows = dates.map((d) =>
        deliveryRepo.create({
          subscriptionId: sub.id,
          deliveryDate: d,
          status: DeliveryStatus.SCHEDULED,
        }),
      );
      if (typeof deliveryRepo.createQueryBuilder === 'function') {
        await deliveryRepo
          .createQueryBuilder()
          .insert()
          .into(SubscriptionDelivery)
          .values(rows)
          .orIgnore()
          .execute();
      } else {
        await deliveryRepo.save(rows);
      }
    }

    const refreshed = params.manager
      ? await this.refreshSubscriptionCountersWithRepo(sub.id, subRepo)
      : await this.refreshSubscriptionCounters(sub.id);

    this.whatsappService?.notifySubscriptionActivated(refreshed);
    return { subscription: refreshed, alreadyActive: false, cancelled: false };
  }

  private async refreshSubscriptionCountersWithRepo(
    subscriptionId: string,
    subRepo: Repository<Subscription>,
  ): Promise<Subscription> {
    const sub = await subRepo.findOne({
      where: { id: subscriptionId },
      relations: { deliveries: true, plan: true, user: true },
    });
    if (!sub) {
      throw new NotFoundException(`Subscription #${subscriptionId} not found`);
    }

    const deliveredCount = sub.deliveries.filter(
      (d) => d.status === DeliveryStatus.DELIVERED,
    ).length;
    const remainingCount = sub.deliveries.filter(
      (d) =>
        d.status === DeliveryStatus.SCHEDULED ||
        d.status === DeliveryStatus.OUT_FOR_DELIVERY,
    ).length;

    sub.completedDeliveries = deliveredCount;
    sub.remainingDeliveries = remainingCount;

    const scheduledDates = sub.deliveries
      .filter((d) => d.status !== DeliveryStatus.SKIPPED)
      .map((d) => d.deliveryDate)
      .sort();
    if (scheduledDates.length > 0) {
      sub.endDate = scheduledDates[scheduledDates.length - 1];
    }

    if (
      sub.status === SubscriptionStatus.ACTIVE &&
      remainingCount === 0 &&
      deliveredCount >= sub.totalDeliveries
    ) {
      sub.status = SubscriptionStatus.COMPLETED;
    }

    await subRepo.save(sub);
    sub.deliveries.sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
    return sub;
  }

  async verifySubscriptionPayment(
    userId: string,
    input: VerifySubscriptionPaymentInput,
  ): Promise<Subscription> {
    const sub = await this.subscriptionRepository.findOne({
      where: { id: input.subscriptionId },
      relations: { plan: true, user: true, deliveries: true },
    });
    if (!sub) {
      throw new NotFoundException('Subscription not found');
    }
    if (sub.userId !== userId) {
      throw new ForbiddenException('Not authorized for this subscription');
    }

    if (
      sub.status === SubscriptionStatus.ACTIVE &&
      sub.paymentStatus === PaymentStatus.PAID &&
      sub.razorpayPaymentId === input.razorpayPaymentId
    ) {
      return this.refreshSubscriptionCounters(sub.id);
    }

    if (sub.status === SubscriptionStatus.CANCELLED) {
      throw new BadRequestException(
        'This subscription was cancelled. Please start a new subscription.',
      );
    }

    try {
      await this.paymentsService.confirmSubscriptionPayment({
        subscriptionId: sub.id,
        expectedRazorpayOrderId: sub.razorpayOrderId,
        userId,
        amount: sub.amountPaid,
        razorpayOrderId: input.razorpayOrderId,
        razorpayPaymentId: input.razorpayPaymentId,
        razorpaySignature: input.razorpaySignature,
      });
    } catch (err) {
      if (
        err instanceof BadRequestException &&
        err.message === 'Invalid payment signature'
      ) {
        if (sub.paymentStatus !== PaymentStatus.PAID) {
          sub.paymentStatus = PaymentStatus.FAILED;
          await this.subscriptionRepository.save(sub);
        }
      }
      throw err;
    }

    const result = await this.activateSubscriptionFromVerifiedPayment({
      subscriptionId: sub.id,
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
    });

    if (result.cancelled) {
      throw new BadRequestException(
        'Subscription was cancelled while verifying payment. Please contact support for a refund.',
      );
    }

    return result.subscription;
  }

  async skipSubscriptionDay(
    userId: string,
    subscriptionId: string,
    deliveryDate: string,
  ): Promise<Subscription> {
    const sub = await this.subscriptionRepository.findOne({
      where: { id: subscriptionId },
      relations: { plan: true, deliveries: true, user: true },
    });
    if (!sub) throw new NotFoundException('Subscription not found');
    if (sub.userId !== userId) throw new ForbiddenException('Not authorized');
    if (sub.status !== SubscriptionStatus.ACTIVE) {
      throw new BadRequestException('Only active subscriptions can skip days');
    }

    this.assertBeforeCutoff(deliveryDate);

    const target = sub.deliveries.find(
      (d) =>
        d.deliveryDate === deliveryDate && d.status === DeliveryStatus.SCHEDULED,
    );
    if (!target) {
      throw new NotFoundException(
        `No scheduled delivery found on ${deliveryDate}`,
      );
    }

    target.status = DeliveryStatus.SKIPPED;
    await this.deliveryRepository.save(target);

    // Auto-rollover: add 1 scheduled delivery on the next allowed date after current max date
    const allDates = sub.deliveries.map((d) => d.deliveryDate).sort();
    let nextDate = this.addDays(allDates[allDates.length - 1] || deliveryDate, 1);
    let safety = 0;
    while (!this.isAllowedDay(nextDate, sub.plan.deliveryDays) && safety < 30) {
      nextDate = this.addDays(nextDate, 1);
      safety++;
    }

    const rollover = this.deliveryRepository.create({
      subscriptionId: sub.id,
      deliveryDate: nextDate,
      status: DeliveryStatus.SCHEDULED,
    });
    await this.deliveryRepository.save(rollover);

    const refreshed = await this.refreshSubscriptionCounters(sub.id);
    this.whatsappService?.notifySubscriptionDaySkipped(refreshed, deliveryDate);
    return refreshed;
  }

  async pauseSubscription(
    userId: string,
    subscriptionId: string,
  ): Promise<Subscription> {
    const sub = await this.subscriptionRepository.findOne({
      where: { id: subscriptionId },
      relations: { plan: true, deliveries: true, user: true },
    });
    if (!sub) throw new NotFoundException('Subscription not found');
    if (sub.userId !== userId) throw new ForbiddenException('Not authorized');
    if (sub.status !== SubscriptionStatus.ACTIVE) {
      throw new BadRequestException('Subscription is not active');
    }

    sub.status = SubscriptionStatus.PAUSED;
    await this.subscriptionRepository.save(sub);
    const refreshed = await this.refreshSubscriptionCounters(sub.id);
    this.whatsappService?.notifySubscriptionPaused(refreshed);
    return refreshed;
  }

  async resumeSubscription(
    userId: string,
    subscriptionId: string,
    resumeDate: string,
  ): Promise<Subscription> {
    const sub = await this.subscriptionRepository.findOne({
      where: { id: subscriptionId },
      relations: { plan: true, deliveries: true, user: true },
    });
    if (!sub) throw new NotFoundException('Subscription not found');
    if (sub.userId !== userId) throw new ForbiddenException('Not authorized');
    if (sub.status !== SubscriptionStatus.PAUSED) {
      throw new BadRequestException('Subscription is not paused');
    }

    const { dateStr: todayIst, hour } = this.getIstNowParts();
    const minResume =
      hour >= CUTOFF_HOUR_IST
        ? this.addDays(todayIst, 2)
        : this.addDays(todayIst, 1);
    const effectiveStart = resumeDate < minResume ? minResume : resumeDate;

    // Reschedule all remaining SCHEDULED deliveries starting from effectiveStart
    const pending = sub.deliveries.filter(
      (d) => d.status === DeliveryStatus.SCHEDULED,
    );
    const newDates = this.generateDeliveryDates(
      effectiveStart,
      pending.length,
      sub.plan.deliveryDays,
    );
    for (let i = 0; i < pending.length; i++) {
      pending[i].deliveryDate = newDates[i];
    }
    if (pending.length > 0) {
      await this.deliveryRepository.save(pending);
    }

    sub.status = SubscriptionStatus.ACTIVE;
    await this.subscriptionRepository.save(sub);
    const refreshed = await this.refreshSubscriptionCounters(sub.id);
    this.whatsappService?.notifySubscriptionResumed(refreshed, effectiveStart);
    return refreshed;
  }

  async updatePreferences(
    userId: string,
    input: UpdateSubscriptionPreferencesInput,
  ): Promise<Subscription> {
    const sub = await this.subscriptionRepository.findOne({
      where: { id: input.subscriptionId },
      relations: { plan: true, deliveries: true, user: true },
    });
    if (!sub) throw new NotFoundException('Subscription not found');
    if (sub.userId !== userId) throw new ForbiddenException('Not authorized');

    if (input.timeSlot) sub.timeSlot = input.timeSlot;
    if (input.notes !== undefined) sub.notes = input.notes.trim() || undefined;
    await this.subscriptionRepository.save(sub);
    return this.refreshSubscriptionCounters(sub.id);
  }

  // ---- Admin Queries & Mutations ----

  async adminGetAllSubscriptions(
    status?: SubscriptionStatus,
    pincode?: string,
  ): Promise<Subscription[]> {
    const qb = this.subscriptionRepository
      .createQueryBuilder('sub')
      .leftJoinAndSelect('sub.plan', 'plan')
      .leftJoinAndSelect('sub.user', 'user')
      .orderBy('sub.createdAt', 'DESC');

    if (status) qb.andWhere('sub.status = :status', { status });
    if (pincode && pincode.trim()) {
      qb.andWhere('sub.pincode = :pincode', { pincode: pincode.trim() });
    }

    return qb.getMany();
  }

  async adminGetDailyDeliveries(
    date: string,
    pincode?: string,
  ): Promise<SubscriptionDelivery[]> {
    const qb = this.deliveryRepository
      .createQueryBuilder('del')
      .leftJoinAndSelect('del.subscription', 'sub')
      .leftJoinAndSelect('sub.user', 'user')
      .leftJoinAndSelect('sub.plan', 'plan')
      .where('del.deliveryDate = :date', { date })
      .andWhere('sub.status = :activeStatus', {
        activeStatus: SubscriptionStatus.ACTIVE,
      })
      .orderBy('sub.pincode', 'ASC')
      .addOrderBy('sub.timeSlot', 'ASC');

    if (pincode && pincode.trim()) {
      qb.andWhere('sub.pincode = :pincode', { pincode: pincode.trim() });
    }

    return qb.getMany();
  }

  async adminUpdateDeliveryStatus(
    input: UpdateSubscriptionDeliveryInput,
  ): Promise<SubscriptionDelivery> {
    const delivery = await this.deliveryRepository.findOne({
      where: { id: input.deliveryId },
      relations: { subscription: { user: true, plan: true } },
    });
    if (!delivery) {
      throw new NotFoundException('Delivery record not found');
    }

    delivery.status = input.status;
    if (input.assignedRider !== undefined) {
      delivery.assignedRider = input.assignedRider.trim() || undefined;
    }
    if (input.proofNote !== undefined) {
      delivery.proofNote = input.proofNote.trim() || undefined;
    }

    await this.deliveryRepository.save(delivery);
    await this.refreshSubscriptionCounters(delivery.subscriptionId);
    this.whatsappService?.notifySubscriptionDropUpdate(delivery);

    return delivery;
  }

  async adminUpdateSubscriptionStatus(
    subscriptionId: string,
    status: SubscriptionStatus,
  ): Promise<Subscription> {
    const sub = await this.subscriptionRepository.findOne({
      where: { id: subscriptionId },
      relations: { plan: true, user: true, deliveries: true },
    });
    if (!sub) {
      throw new NotFoundException('Subscription not found');
    }

    sub.status = status;
    await this.subscriptionRepository.save(sub);
    this.logger.log(`Admin updated subscription #${sub.id} status to ${status}`);
    return this.refreshSubscriptionCounters(sub.id);
  }
}
