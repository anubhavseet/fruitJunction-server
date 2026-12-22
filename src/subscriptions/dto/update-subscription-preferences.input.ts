import { InputType, Field, ID } from '@nestjs/graphql';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { DeliveryTimeSlot } from '../entities/subscription.entity';

@InputType({ description: 'Customer preference updates for an existing subscription' })
export class UpdateSubscriptionPreferencesInput {
  @Field(() => ID)
  @IsNotEmpty()
  @IsString()
  subscriptionId: string;

  @Field(() => DeliveryTimeSlot, { nullable: true })
  @IsOptional()
  @IsEnum(DeliveryTimeSlot)
  timeSlot?: DeliveryTimeSlot;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  notes?: string;
}
