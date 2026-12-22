import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WebhookEvent } from './entities/webhook-event.entity';
import { Payment } from '../payments/entities/payment.entity';
import { Order } from '../orders/entities/order.entity';
import { Subscription } from '../subscriptions/entities/subscription.entity';
import { SubscriptionDelivery } from '../subscriptions/entities/subscription-delivery.entity';
import { PaymentsModule } from '../payments/payments.module';
import { OrdersModule } from '../orders/orders.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { WebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';
import { WebhooksResolver } from './webhooks.resolver';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      WebhookEvent,
      Payment,
      Order,
      Subscription,
      SubscriptionDelivery,
    ]),
    PaymentsModule,
    OrdersModule,
    SubscriptionsModule,
  ],
  controllers: [WebhooksController],
  providers: [WebhooksService, WebhooksResolver],
  exports: [WebhooksService],
})
export class WebhooksModule {}
