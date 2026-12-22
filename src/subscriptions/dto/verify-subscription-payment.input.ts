import { InputType, Field, ID } from '@nestjs/graphql';
import { IsNotEmpty, IsString } from 'class-validator';

@InputType({ description: 'Payload to verify Razorpay subscription checkout payment' })
export class VerifySubscriptionPaymentInput {
  @Field(() => ID)
  @IsNotEmpty()
  @IsString()
  subscriptionId: string;

  @Field(() => String)
  @IsNotEmpty()
  @IsString()
  razorpayOrderId: string;

  @Field(() => String)
  @IsNotEmpty()
  @IsString()
  razorpayPaymentId: string;

  @Field(() => String)
  @IsNotEmpty()
  @IsString()
  razorpaySignature: string;
}
