import { ObjectType, Field, Int } from '@nestjs/graphql';
import { Subscription } from '../entities/subscription.entity';

@ObjectType({ description: 'Response returned after initiating a subscription checkout' })
export class CreateSubscriptionResponse {
  @Field(() => Subscription)
  subscription: Subscription;

  @Field(() => String)
  razorpayOrderId: string;

  @Field(() => Int, { description: 'Amount in paise' })
  amount: number;

  @Field(() => String)
  currency: string;

  @Field(() => String)
  keyId: string;
}
