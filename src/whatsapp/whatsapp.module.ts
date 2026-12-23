import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WhatsAppConversation } from './entities/whatsapp-conversation.entity';
import { WhatsAppMessage } from './entities/whatsapp-message.entity';
import { User } from '../users/entities/users.entity';
import { Order } from '../orders/entities/order.entity';
import { Subscription } from '../subscriptions/entities/subscription.entity';
import { SubscriptionDelivery } from '../subscriptions/entities/subscription-delivery.entity';
import { WhatsAppService } from './whatsapp.service';
import { WhatsAppController } from './whatsapp.controller';
import { WhatsAppResolver } from './whatsapp.resolver';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      WhatsAppConversation,
      WhatsAppMessage,
      User,
      Order,
      Subscription,
      SubscriptionDelivery,
    ]),
  ],
  controllers: [WhatsAppController],
  providers: [WhatsAppService, WhatsAppResolver],
  exports: [WhatsAppService],
})
export class WhatsAppModule {}
