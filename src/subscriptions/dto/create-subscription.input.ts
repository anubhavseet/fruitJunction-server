import { InputType, Field, ID } from '@nestjs/graphql';
import { IsNotEmpty, IsString, IsOptional, IsEnum } from 'class-validator';
import { DeliveryTimeSlot } from '../entities/subscription.entity';

@InputType({ description: 'Input for creating a new subscription' })
export class CreateSubscriptionInput {
  @Field(() => ID)
  @IsNotEmpty()
  @IsString()
  planId: string;

  @Field(() => String)
  @IsNotEmpty()
  @IsString()
  startDate: string; // YYYY-MM-DD

  @Field(() => DeliveryTimeSlot, { defaultValue: DeliveryTimeSlot.SLOT_6_8_AM })
  @IsEnum(DeliveryTimeSlot)
  timeSlot: DeliveryTimeSlot;

  @Field(() => String)
  @IsNotEmpty()
  @IsString()
  deliveryAddress: string;

  @Field(() => String)
  @IsNotEmpty()
  @IsString()
  pincode: string;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  notes?: string;
}
