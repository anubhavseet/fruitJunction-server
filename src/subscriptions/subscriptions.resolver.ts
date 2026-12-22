import { Resolver, Query, Mutation, Args, ID } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { SubscriptionsService } from './subscriptions.service';
import { SubscriptionPlan } from './entities/subscription-plan.entity';
import {
  Subscription,
  SubscriptionStatus,
} from './entities/subscription.entity';
import { SubscriptionDelivery } from './entities/subscription-delivery.entity';
import { CreateSubscriptionInput } from './dto/create-subscription.input';
import { CreateSubscriptionResponse } from './dto/create-subscription.response';
import { VerifySubscriptionPaymentInput } from './dto/verify-subscription-payment.input';
import { UpdateSubscriptionDeliveryInput } from './dto/update-subscription-delivery.input';
import { UpdateSubscriptionPreferencesInput } from './dto/update-subscription-preferences.input';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { User, UserRole } from '../users/entities/users.entity';

@Resolver(() => Subscription)
export class SubscriptionsResolver {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  // ---- Public queries ----

  @Query(() => [SubscriptionPlan], {
    name: 'subscriptionPlans',
    description: 'Get all active subscription plans',
  })
  async getSubscriptionPlans(): Promise<SubscriptionPlan[]> {
    return this.subscriptionsService.getActivePlans();
  }

  @Query(() => SubscriptionPlan, {
    name: 'subscriptionPlan',
    description: 'Get a single active subscription plan by slug',
  })
  async getSubscriptionPlan(
    @Args('slug') slug: string,
  ): Promise<SubscriptionPlan> {
    return this.subscriptionsService.getPlanBySlug(slug);
  }

  // ---- Customer queries & mutations ----

  @Query(() => [Subscription], {
    name: 'mySubscriptions',
    description: 'Get subscriptions belonging to the logged-in user',
  })
  @UseGuards(GqlAuthGuard)
  async getMySubscriptions(
    @CurrentUser() user: User,
  ): Promise<Subscription[]> {
    return this.subscriptionsService.getUserSubscriptions(user.userId);
  }

  @Mutation(() => CreateSubscriptionResponse, {
    description: 'Initiate a new subscription checkout and Razorpay order',
  })
  @UseGuards(GqlAuthGuard)
  async createSubscription(
    @CurrentUser() user: User,
    @Args('input') input: CreateSubscriptionInput,
  ): Promise<CreateSubscriptionResponse> {
    return this.subscriptionsService.createSubscription(user.userId, input);
  }

  @Mutation(() => CreateSubscriptionResponse, {
    description: 'Initiate a new Razorpay payment order for a pending subscription',
  })
  @UseGuards(GqlAuthGuard)
  async retrySubscriptionPayment(
    @CurrentUser() user: User,
    @Args('subscriptionId', { type: () => ID }) subscriptionId: string,
  ): Promise<CreateSubscriptionResponse> {
    return this.subscriptionsService.retrySubscriptionPayment(
      user.userId,
      subscriptionId,
    );
  }

  @Mutation(() => Subscription, {
    description: 'Cancel an unpaid pending subscription',
  })
  @UseGuards(GqlAuthGuard)
  async cancelSubscription(
    @CurrentUser() user: User,
    @Args('subscriptionId', { type: () => ID }) subscriptionId: string,
  ): Promise<Subscription> {
    return this.subscriptionsService.cancelSubscription(
      user.userId,
      subscriptionId,
    );
  }

  @Mutation(() => Subscription, {
    description: 'Verify payment and activate subscription with daily schedule',
  })
  @UseGuards(GqlAuthGuard)
  async verifySubscriptionPayment(
    @CurrentUser() user: User,
    @Args('input') input: VerifySubscriptionPaymentInput,
  ): Promise<Subscription> {
    return this.subscriptionsService.verifySubscriptionPayment(
      user.userId,
      input,
    );
  }

  @Mutation(() => Subscription, {
    description: 'Skip a scheduled delivery day (8 PM IST cutoff) with auto rollover',
  })
  @UseGuards(GqlAuthGuard)
  async skipSubscriptionDay(
    @CurrentUser() user: User,
    @Args('subscriptionId', { type: () => ID }) subscriptionId: string,
    @Args('deliveryDate') deliveryDate: string,
  ): Promise<Subscription> {
    return this.subscriptionsService.skipSubscriptionDay(
      user.userId,
      subscriptionId,
      deliveryDate,
    );
  }

  @Mutation(() => Subscription, {
    description: 'Pause an active subscription',
  })
  @UseGuards(GqlAuthGuard)
  async pauseSubscription(
    @CurrentUser() user: User,
    @Args('subscriptionId', { type: () => ID }) subscriptionId: string,
  ): Promise<Subscription> {
    return this.subscriptionsService.pauseSubscription(
      user.userId,
      subscriptionId,
    );
  }

  @Mutation(() => Subscription, {
    description: 'Resume a paused subscription starting on resumeDate',
  })
  @UseGuards(GqlAuthGuard)
  async resumeSubscription(
    @CurrentUser() user: User,
    @Args('subscriptionId', { type: () => ID }) subscriptionId: string,
    @Args('resumeDate') resumeDate: string,
  ): Promise<Subscription> {
    return this.subscriptionsService.resumeSubscription(
      user.userId,
      subscriptionId,
      resumeDate,
    );
  }

  @Mutation(() => Subscription, {
    description: 'Update preferred delivery time slot or notes',
  })
  @UseGuards(GqlAuthGuard)
  async updateSubscriptionPreferences(
    @CurrentUser() user: User,
    @Args('input') input: UpdateSubscriptionPreferencesInput,
  ): Promise<Subscription> {
    return this.subscriptionsService.updatePreferences(user.userId, input);
  }

  // ---- Admin queries & mutations ----

  @Query(() => [Subscription], {
    name: 'adminSubscriptions',
    description: 'List all subscriptions (Admin only)',
  })
  @UseGuards(GqlAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async getAdminSubscriptions(
    @Args('status', { type: () => SubscriptionStatus, nullable: true })
    status?: SubscriptionStatus,
    @Args('pincode', { nullable: true }) pincode?: string,
  ): Promise<Subscription[]> {
    return this.subscriptionsService.adminGetAllSubscriptions(status, pincode);
  }

  @Query(() => [SubscriptionDelivery], {
    name: 'adminDailyDeliveries',
    description: 'List morning deliveries for a specific date (Admin only)',
  })
  @UseGuards(GqlAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async getAdminDailyDeliveries(
    @Args('date') date: string,
    @Args('pincode', { nullable: true }) pincode?: string,
  ): Promise<SubscriptionDelivery[]> {
    return this.subscriptionsService.adminGetDailyDeliveries(date, pincode);
  }

  @Mutation(() => SubscriptionDelivery, {
    description: 'Update status or rider for a daily delivery (Admin only)',
  })
  @UseGuards(GqlAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async adminUpdateDeliveryStatus(
    @Args('input') input: UpdateSubscriptionDeliveryInput,
  ): Promise<SubscriptionDelivery> {
    return this.subscriptionsService.adminUpdateDeliveryStatus(input);
  }

  @Mutation(() => Subscription, {
    description: 'Update subscription lifecycle status (Admin only)',
  })
  @UseGuards(GqlAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async adminUpdateSubscriptionStatus(
    @Args('subscriptionId', { type: () => ID }) subscriptionId: string,
    @Args('status', { type: () => SubscriptionStatus }) status: SubscriptionStatus,
  ): Promise<Subscription> {
    return this.subscriptionsService.adminUpdateSubscriptionStatus(
      subscriptionId,
      status,
    );
  }
}
