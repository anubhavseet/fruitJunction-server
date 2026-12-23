import { ObjectType, Field, Int } from '@nestjs/graphql';
import { Order } from '../../orders/entities/order.entity';
import { Subscription } from '../../subscriptions/entities/subscription.entity';
import { User } from '../../users/entities/users.entity';

@ObjectType({ description: 'Meta WhatsApp template definition available in Admin Panel' })
export class WhatsAppTemplateInfo {
  @Field(() => String)
  name: string;

  @Field(() => String)
  label: string;

  @Field(() => String)
  description: string;

  @Field(() => [String])
  placeholders: string[];
}

@ObjectType({ description: 'Live configuration status of WhatsApp Cloud API integration' })
export class WhatsAppStatusResponse {
  @Field(() => Boolean)
  enabled: boolean;

  @Field(() => Boolean)
  configured: boolean;

  @Field(() => String)
  apiVersion: string;

  @Field(() => String)
  webhookUrl: string;

  @Field(() => Int)
  unreadTotal: number;

  @Field(() => [WhatsAppTemplateInfo])
  templates: WhatsAppTemplateInfo[];
}

@ObjectType({ description: 'Customer orders and subscriptions context for Admin chat sidebar' })
export class WhatsAppCustomerContext {
  @Field(() => User, { nullable: true })
  user?: User | null;

  @Field(() => Boolean)
  withinServiceWindow: boolean;

  @Field(() => [Order])
  recentOrders: Order[];

  @Field(() => [Subscription])
  subscriptions: Subscription[];
}
